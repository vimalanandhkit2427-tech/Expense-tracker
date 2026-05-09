import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { GoogleGenerativeAI } from "@google/generative-ai";
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;
const JWT_SECRET = process.env.JWT_SECRET || 'your_fallback_secret_key';
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/expense-tracker';

app.use(cors());
app.use(express.json());

// --- Database Setup (MongoDB) ---
mongoose.connect(MONGODB_URI)
  .then(() => console.log('Connected to MongoDB'))
  .catch(err => console.error('MongoDB connection error:', err));

const userSchema = new mongoose.Schema({
  username: { type: String, required: true, unique: true },
  password: { type: String, required: true }
});

const User = mongoose.model('User', userSchema);

const expenseSchema = new mongoose.Schema({
  description: { type: String, required: true },
  amount: { type: Number, required: true },
  category: { type: String, required: true },
  date: { type: Date, default: Date.now },
  needsReview: { type: Boolean, default: false },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }
});

const Expense = mongoose.model('Expense', expenseSchema);

const budgetSchema = new mongoose.Schema({
  limit: { type: Number, default: 10000 },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true }
});

const Budget = mongoose.model('Budget', budgetSchema);

// --- Auth Middleware ---
const authenticateToken = (req, res, next) => {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) return res.status(401).json({ error: "Access denied" });

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) return res.status(403).json({ error: "Invalid token" });
    req.user = user;
    next();
  });
};

// --- Constants & Helpers ---
const CATEGORIES = ["Food & Dining", "Transport", "Utilities", "Shopping", "Entertainment", "Others"];

const classifyRuleBased = (description) => {
  const desc = description.toLowerCase();
  if (/(food|restaurant|cafe|dinner|lunch|swiggy|zomato)/.test(desc)) return "Food & Dining";
  if (/(uber|ola|metro|bus|petrol|fuel|train)/.test(desc)) return "Transport";
  if (/(electricity|water|bill|recharge|internet|wifi)/.test(desc)) return "Utilities";
  if (/(amazon|flipkart|clothes|shoes|grocery|market)/.test(desc)) return "Shopping";
  if (/(netflix|movie|theatre|game|hotstar)/.test(desc)) return "Entertainment";
  return "Others";
};

// --- API Endpoints ---

// 1. Auth Endpoints
app.post('/api/auth/signup', async (req, res) => {
  const { username, password } = req.body;
  try {
    const hashedPassword = await bcrypt.hash(password, 10);
    const user = await User.create({ username, password: hashedPassword });
    await Budget.create({ userId: user._id, limit: 10000 });
    const token = jwt.sign({ id: user._id, username: user.username }, JWT_SECRET);
    res.json({ token, user: { id: user._id, username: user.username } });
  } catch (error) {
    res.status(400).json({ error: "Username already exists or creation failed" });
  }
});

app.post('/api/auth/login', async (req, res) => {
  const { username, password } = req.body;
  try {
    const user = await User.findOne({ username });
    if (!user || !(await bcrypt.compare(password, user.password))) {
      return res.status(400).json({ error: "Invalid credentials" });
    }
    const token = jwt.sign({ id: user._id, username: user.username }, JWT_SECRET);
    res.json({ token, user: { id: user._id, username: user.username } });
  } catch (error) {
    res.status(500).json({ error: "Login failed" });
  }
});

// 2. Expense Endpoints (Protected)
app.get('/api/expenses', authenticateToken, async (req, res) => {
  try {
    const expenses = await Expense.find({ userId: req.user.id }).sort({ date: -1 });
    res.json(expenses.map(e => ({
      id: e._id,
      description: e.description,
      amount: e.amount,
      category: e.category,
      date: e.date,
      needsReview: e.needsReview
    })));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/expenses', authenticateToken, async (req, res) => {
  const { description, amount, message, apiKey } = req.body;
  const usedApiKey = apiKey || process.env.GEMINI_API_KEY;

  try {
    let finalDesc = description;
    let finalAmount = amount;
    let finalCategory = "Others";
    let needsReview = false;

    if (message) {
      if (usedApiKey) {
        const genAI = new GoogleGenerativeAI(usedApiKey);
        const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });
        const prompt = `Extract transaction from: "${message}". Respond JSON: {"amount": number, "description": "string", "category": "one of [${CATEGORIES.join(", ")}]", "uncertain": boolean}`;
        const result = await model.generateContent(prompt);
        const data = JSON.parse(result.response.text().match(/\{[\s\S]*\}/)[0]);
        finalDesc = data.description;
        finalAmount = data.amount;
        finalCategory = data.category;
        needsReview = data.uncertain || data.category === "Others";
      } else {
        const match = message.match(/(?:rs\.?|inr|\$|amt:?)\s*(\d+(?:\.\d{1,2})?)/i);
        finalAmount = match ? parseFloat(match[1]) : 0;
        finalDesc = message.substring(0, 30);
        finalCategory = classifyRuleBased(message);
        needsReview = true;
      }
    } else {
      finalCategory = classifyRuleBased(description);
      if (finalCategory === "Others" && usedApiKey) {
        const genAI = new GoogleGenerativeAI(usedApiKey);
        const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });
        const prompt = `Categorize: "${description}". Category from [${CATEGORIES.join(", ")}]. Respond JSON: {"category": "string", "uncertain": boolean}`;
        const result = await model.generateContent(prompt);
        const data = JSON.parse(result.response.text().match(/\{[\s\S]*\}/)[0]);
        finalCategory = data.category;
        needsReview = data.uncertain;
      }
    }

    const newExpense = await Expense.create({
      description: finalDesc,
      amount: finalAmount,
      category: finalCategory,
      needsReview,
      userId: req.user.id
    });

    res.json({
      id: newExpense._id,
      description: newExpense.description,
      amount: newExpense.amount,
      category: newExpense.category,
      date: newExpense.date,
      needsReview: newExpense.needsReview
    });
  } catch (error) {
    res.status(500).json({ error: "Processing failed" });
  }
});

app.get('/api/analytics', authenticateToken, async (req, res) => {
  try {
    const expenses = await Expense.find({ userId: req.user.id });
    const totalSpent = expenses.reduce((s, e) => s + e.amount, 0);
    
    const categoryBreakdown = CATEGORIES.map(cat => ({
      name: cat,
      value: expenses.filter(e => e.category === cat).reduce((s, e) => s + e.amount, 0)
    })).filter(c => c.value > 0);

    const budget = await Budget.findOne({ userId: req.user.id });
    const budgetLimit = budget ? budget.limit : 10000;
    const isOverBudget = totalSpent > budgetLimit;

    res.json({ totalSpent, budgetLimit, isOverBudget, overAmount: isOverBudget ? totalSpent - budgetLimit : 0, categoryBreakdown });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.put('/api/budget', authenticateToken, async (req, res) => {
  try {
    const { limit } = req.body;
    await Budget.findOneAndUpdate({ userId: req.user.id }, { limit }, { upsert: true });
    res.json({ success: true, limit });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.put('/api/expenses/:id', authenticateToken, async (req, res) => {
  try {
    const { category } = req.body;
    await Expense.findOneAndUpdate({ _id: req.params.id, userId: req.user.id }, { category, needsReview: false });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.delete('/api/expenses/:id', authenticateToken, async (req, res) => {
  try {
    await Expense.findOneAndDelete({ _id: req.params.id, userId: req.user.id });
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.listen(PORT, () => {
  console.log(`Cloud-Ready MongoDB Auth Backend running on port ${PORT}`);
});
