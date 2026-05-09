import React, { useState, useMemo, useEffect } from 'react';
import { 
  Plus, 
  Trash2, 
  PieChart as PieChartIcon, 
  LayoutDashboard, 
  TrendingUp,
  Wallet,
  BrainCircuit,
  AlertCircle,
  ClipboardCheck,
  Zap,
  LogOut,
  User as UserIcon,
  Lock
} from 'lucide-react';
import { 
  PieChart, 
  Pie, 
  Cell, 
  ResponsiveContainer, 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  Tooltip, 
  Legend 
} from 'recharts';
import { motion, AnimatePresence } from 'framer-motion';

const CATEGORIES = ["Food & Dining", "Transport", "Utilities", "Shopping", "Entertainment", "Others"];
const COLORS = ['#0ea5e9', '#6366f1', '#a855f7', '#ec4899', '#f43f5e', '#f59e0b'];
const API_BASE = "http://localhost:5000/api";

function App() {
  const [user, setUser] = useState(JSON.parse(localStorage.getItem('user')) || null);
  const [token, setToken] = useState(localStorage.getItem('token') || '');
  const [authMode, setAuthMode] = useState('login'); // 'login' or 'signup'
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');

  const [expenses, setExpenses] = useState([]);
  const [analytics, setAnalytics] = useState({ totalSpent: 0, budgetLimit: 10000, isOverBudget: false, categoryBreakdown: [] });
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [rawMessage, setRawMessage] = useState('');
  const [isParsing, setIsParsing] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isAutoAdding, setIsAutoAdding] = useState(false);
  const [isEditingBudget, setIsEditingBudget] = useState(false);
  const [newBudgetLimit, setNewBudgetLimit] = useState('');
  const [reviewingExpense, setReviewingExpense] = useState(null);
  const [clipboardContent, setClipboardContent] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [apiKey] = useState(localStorage.getItem('gemini_api_key') || '');

  useEffect(() => {
    if (token) {
      fetchExpenses();
      fetchAnalytics();
    }
  }, [token]);

  const fetchExpenses = async () => {
    try {
      const res = await fetch(`${API_BASE}/expenses`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.status === 401 || res.status === 403) return handleLogout();
      const data = await res.json();
      setExpenses(data);
    } catch (err) { console.error("Fetch failed", err); }
  };

  const fetchAnalytics = async () => {
    try {
      const res = await fetch(`${API_BASE}/analytics`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.status === 401 || res.status === 403) return handleLogout();
      const data = await res.json();
      setAnalytics(data);
    } catch (err) { console.error("Analytics failed", err); }
  };

  const handleAuth = async (e) => {
    e.preventDefault();
    setAuthError('');
    try {
      const res = await fetch(`${API_BASE}/auth/${authMode}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      });
      const data = await res.json();
      if (data.error) return setAuthError(data.error);
      
      localStorage.setItem('token', data.token);
      localStorage.setItem('user', JSON.stringify(data.user));
      setToken(data.token);
      setUser(data.user);
    } catch (err) { setAuthError("Authentication failed"); }
  };

  const handleLogout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setToken('');
    setUser(null);
    setExpenses([]);
  };

  // Clipboard Watcher
  useEffect(() => {
    if (!token) return;
    const checkClipboard = async () => {
      if (!isListening || document.hidden) return;
      try {
        const text = await navigator.clipboard.readText();
        if (text && text !== clipboardContent) {
          if (/(rs\.?|inr|\$|spent|paid|received|amt)/i.test(text)) {
            setClipboardContent(text);
            setRawMessage(text);
            if (isAutoAdding) await processMessage({ message: text });
          }
        }
      } catch (err) { if (err.name !== 'NotAllowedError') console.error("Clipboard error:", err); }
    };

    let interval;
    if (isListening) {
      interval = setInterval(checkClipboard, 2000);
      window.addEventListener('focus', checkClipboard);
    }
    return () => { clearInterval(interval); window.removeEventListener('focus', checkClipboard); };
  }, [isListening, isAutoAdding, clipboardContent, token]);

  const processMessage = async (payload) => {
    setIsParsing(true);
    try {
      const res = await fetch(`${API_BASE}/expenses`, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ ...payload, apiKey })
      });
      const newExp = await res.json();
      setExpenses(prev => [newExp, ...prev]);
      if (newExp.needsReview) setReviewingExpense(newExp);
      setRawMessage('');
      fetchAnalytics();
    } catch (err) { console.error("Process failed", err); }
    setIsParsing(false);
  };

  const handleAddExpense = async (e) => {
    e.preventDefault();
    if (!description || !amount) return;
    setIsLoading(true);
    await processMessage({ description, amount: parseFloat(amount) });
    setDescription('');
    setAmount('');
    setIsLoading(false);
  };

  const updateCategory = async (id, category) => {
    try {
      await fetch(`${API_BASE}/expenses/${id}`, {
        method: 'PUT',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ category })
      });
      fetchExpenses();
      fetchAnalytics();
      setReviewingExpense(null);
    } catch (err) { console.error("Update failed", err); }
  };

  const deleteExpense = async (id) => {
    try {
      await fetch(`${API_BASE}/expenses/${id}`, { 
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      fetchExpenses();
      fetchAnalytics();
    } catch (err) { console.error("Delete failed", err); }
  };

  const handleUpdateBudget = async () => {
    if (!newBudgetLimit || isNaN(newBudgetLimit)) return;
    try {
      await fetch(`${API_BASE}/budget`, {
        method: 'PUT',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ limit: parseFloat(newBudgetLimit) })
      });
      fetchAnalytics();
      setIsEditingBudget(false);
      setNewBudgetLimit('');
    } catch (err) { console.error("Budget update failed", err); }
  };

  if (!token) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl p-8 shadow-2xl">
          <div className="text-center mb-8">
            <div className="inline-flex p-4 bg-primary-500/10 rounded-2xl text-primary-500 mb-4">
              <BrainCircuit size={40} />
            </div>
            <h1 className="text-2xl font-bold text-white">Welcome Back</h1>
            <p className="text-slate-400">Sign in to manage your micro-expenses</p>
          </div>

          <form onSubmit={handleAuth} className="space-y-4">
            <div className="relative">
              <UserIcon className="absolute left-3 top-3 text-slate-500" size={20} />
              <input type="text" placeholder="Username" value={username} onChange={(e) => setUsername(e.target.value)} className="input-field pl-10" required />
            </div>
            <div className="relative">
              <Lock className="absolute left-3 top-3 text-slate-500" size={20} />
              <input type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} className="input-field pl-10" required />
            </div>
            {authError && <p className="text-rose-500 text-sm text-center">{authError}</p>}
            <button type="submit" className="btn-primary w-full py-3 text-lg font-bold">
              {authMode === 'login' ? 'Login' : 'Create Account'}
            </button>
          </form>

          <div className="mt-6 text-center">
            <button onClick={() => setAuthMode(authMode === 'login' ? 'signup' : 'login')} className="text-primary-400 hover:text-primary-300 text-sm font-medium">
              {authMode === 'login' ? "Don't have an account? Sign Up" : "Already have an account? Login"}
            </button>
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200 p-4 md:p-8 font-sans">
      <header className="max-w-7xl mx-auto mb-8 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold bg-gradient-to-r from-primary-400 to-indigo-400 bg-clip-text text-transparent flex items-center gap-3">
            <BrainCircuit className="text-primary-500 w-8 h-8" />
            AI Micro-Expense Tracker
          </h1>
          <p className="text-slate-400 mt-1">Hello, {user?.username} • Secure Cloud Sync</p>
        </div>
        <button onClick={handleLogout} className="flex items-center gap-2 px-4 py-2 bg-slate-800 hover:bg-rose-500/20 hover:text-rose-400 rounded-xl transition-all border border-slate-700">
          <LogOut size={18} />
          <span>Logout</span>
        </button>
      </header>

      <main className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 space-y-6">
          <div className="card border-primary-500/30 bg-primary-500/5">
            <h2 className="text-xl font-semibold mb-4 flex items-center gap-2"><BrainCircuit size={20} className="text-primary-400" />Quick AI Parse</h2>
            <div className="mb-4">
              <button onClick={() => setIsListening(!isListening)} className={`w-full flex items-center justify-between p-3 rounded-xl border transition-all ${isListening ? 'bg-emerald-500/10 border-emerald-500/50 text-emerald-400' : 'bg-slate-800/50 border-slate-700 text-slate-400'}`}>
                <div className="flex items-center gap-2"><Zap size={18} className={isListening ? 'animate-pulse' : ''} /><span className="text-sm font-medium">Auto-Listen Clipboard</span></div>
                <div className={`w-10 h-5 rounded-full relative transition-colors ${isListening ? 'bg-emerald-500' : 'bg-slate-700'}`}><div className={`absolute top-1 w-3 h-3 bg-white rounded-full transition-all ${isListening ? 'left-6' : 'left-1'}`} /></div>
              </button>
              {isListening && (
                <motion.button initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} onClick={() => setIsAutoAdding(!isAutoAdding)} className={`w-full mt-2 flex items-center justify-between p-3 rounded-xl border transition-all ${isAutoAdding ? 'bg-indigo-500/10 border-indigo-500/50 text-indigo-400' : 'bg-slate-800/30 border-slate-700/50 text-slate-500'}`}>
                  <div className="flex items-center gap-2"><Zap size={16} className={isAutoAdding ? 'fill-indigo-400' : ''} /><span className="text-xs font-medium">Zero-Effort Auto-Add</span></div>
                  <div className={`w-8 h-4 rounded-full relative transition-colors ${isAutoAdding ? 'bg-indigo-500' : 'bg-slate-700'}`}><div className={`absolute top-0.5 w-3 h-3 bg-white rounded-full transition-all ${isAutoAdding ? 'left-4.5' : 'left-0.5'}`} /></div>
                </motion.button>
              )}
            </div>
            <form onSubmit={(e) => { e.preventDefault(); processMessage({ message: rawMessage }); }} className="space-y-4">
              <textarea value={rawMessage} onChange={(e) => setRawMessage(e.target.value)} placeholder="Paste banking SMS here..." className="input-field h-24 resize-none" required />
              <button type="submit" disabled={isParsing || !rawMessage} className="btn-primary w-full flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-500">
                {isParsing ? <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <><BrainCircuit size={20} /><span>Extract with AI</span></>}
              </button>
            </form>
          </div>

          <div className="card">
            <h2 className="text-xl font-semibold mb-4 flex items-center gap-2"><Plus size={20} className="text-primary-400" />Add Transaction</h2>
            <form onSubmit={handleAddExpense} className="space-y-4">
              <input type="text" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Description" className="input-field" required />
              <input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Amount" className="input-field" step="0.01" required />
              <button type="submit" disabled={isLoading} className="btn-primary w-full flex items-center justify-center gap-2">{isLoading ? <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : <><Plus size={20} /><span>Track Expense</span></>}</button>
            </form>
          </div>

          <div className="card">
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-xl font-semibold flex items-center gap-2"><Wallet size={20} className="text-primary-400" />Budget Overview</h2>
              <button onClick={() => { setIsEditingBudget(!isEditingBudget); setNewBudgetLimit(analytics.budgetLimit); }} className="text-xs text-primary-400 hover:text-primary-300 font-medium">{isEditingBudget ? 'Cancel' : 'Edit'}</button>
            </div>
            <div className="space-y-4">
              {isEditingBudget ? (
                <div className="flex gap-2">
                  <input type="number" value={newBudgetLimit} onChange={(e) => setNewBudgetLimit(e.target.value)} className="input-field py-1 text-sm" placeholder="New limit" />
                  <button onClick={handleUpdateBudget} className="btn-primary py-1 px-3 text-xs">Save</button>
                </div>
              ) : (
                <div className="flex justify-between items-end">
                  <div><p className="text-sm text-slate-400">Total Spent</p><p className="text-3xl font-bold">${analytics.totalSpent.toFixed(2)}</p></div>
                  <div className="text-right"><p className="text-sm text-slate-400">Monthly Budget</p><p className="text-lg font-semibold">${analytics.budgetLimit}</p></div>
                </div>
              )}
              <div className="relative h-4 bg-slate-900 rounded-full overflow-hidden">
                <motion.div initial={{ width: 0 }} animate={{ width: `${Math.min((analytics.totalSpent / analytics.budgetLimit) * 100, 100)}%` }} className={`h-full rounded-full ${analytics.isOverBudget ? 'bg-rose-500' : 'bg-primary-500'}`} />
              </div>
              {analytics.isOverBudget && <div className="flex items-center gap-2 text-rose-400 text-sm bg-rose-500/10 p-3 rounded-lg border border-rose-500/20"><AlertCircle size={16} /><span>Budget exceeded by ${analytics.overAmount.toFixed(2)}</span></div>}
            </div>
          </div>
        </div>

        <div className="lg:col-span-8 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="card h-80">
              <h2 className="text-lg font-semibold mb-4 flex items-center gap-2"><PieChartIcon size={20} className="text-primary-400" />Spending by Category</h2>
              <div className="h-full pb-8">
                {analytics.categoryBreakdown.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={analytics.categoryBreakdown} cx="50%" cy="50%" innerRadius={60} outerRadius={80} paddingAngle={5} dataKey="value">
                        {analytics.categoryBreakdown.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                      </Pie>
                      <Tooltip contentStyle={{ backgroundColor: '#1e293b', border: 'none', borderRadius: '8px', color: '#f1f5f9' }} />
                      <Legend verticalAlign="bottom" height={36}/>
                    </PieChart>
                  </ResponsiveContainer>
                ) : <div className="h-full flex items-center justify-center text-slate-500">No data yet</div>}
              </div>
            </div>
            <div className="card h-80">
              <h2 className="text-lg font-semibold mb-4 flex items-center gap-2"><TrendingUp size={20} className="text-primary-400" />Category Analysis</h2>
              <div className="h-full pb-8">
                {analytics.categoryBreakdown.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={analytics.categoryBreakdown}>
                      <XAxis dataKey="name" hide />
                      <YAxis stroke="#94a3b8" fontSize={12} />
                      <Tooltip cursor={{ fill: 'rgba(255,255,255,0.05)' }} contentStyle={{ backgroundColor: '#1e293b', border: 'none', borderRadius: '8px' }} />
                      <Bar dataKey="value" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : <div className="h-full flex items-center justify-center text-slate-500">No analysis available</div>}
              </div>
            </div>
          </div>

          <div className="card overflow-hidden">
            <h2 className="text-xl font-semibold mb-4 flex items-center gap-2"><LayoutDashboard size={20} className="text-primary-400" />Recent Transactions</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead><tr className="text-slate-400 border-b border-slate-700"><th className="pb-3 font-medium">Description</th><th className="pb-3 font-medium">Category</th><th className="pb-3 font-medium">Date</th><th className="pb-3 font-medium text-right">Amount</th><th className="pb-3 font-medium text-center">Action</th></tr></thead>
                <tbody className="divide-y divide-slate-800">
                  <AnimatePresence>
                    {expenses.length > 0 ? expenses.map((exp) => (
                      <motion.tr key={exp.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className={`group hover:bg-slate-800/30 transition-colors ${exp.needsReview ? 'bg-amber-500/5 border-l-2 border-amber-500' : ''}`}>
                        <td className="py-4 font-medium">{exp.description}{exp.needsReview && <span className="ml-2 text-[10px] text-amber-500 font-bold"> REVIEW</span>}</td>
                        <td className="py-4"><button onClick={() => setReviewingExpense(exp)} className={`px-2 py-1 rounded-full text-xs font-medium transition-all ${exp.needsReview ? 'bg-amber-500/20 text-amber-500 border border-amber-500/30' : 'bg-primary-500/10 text-primary-400 border border-primary-500/20'}`}>{exp.category}</button></td>
                        <td className="py-4 text-slate-400">{new Date(exp.date).toLocaleDateString()}</td>
                        <td className="py-4 text-right font-semibold">${exp.amount.toFixed(2)}</td>
                        <td className="py-4 text-center"><button onClick={() => deleteExpense(exp.id)} className="text-slate-500 hover:text-rose-400 transition-colors"><Trash2 size={16} /></button></td>
                      </motion.tr>
                    )) : <tr><td colSpan="5" className="py-8 text-center text-slate-500 italic">No transactions</td></tr>}
                  </AnimatePresence>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </main>

      <AnimatePresence>
        {reviewingExpense && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 bg-slate-950/80 backdrop-blur-md" onClick={() => setReviewingExpense(null)} />
            <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }} className="relative w-full max-w-lg bg-slate-900 border border-slate-700 rounded-3xl shadow-2xl p-6">
              <h2 className="text-xl font-bold mb-2">Review Category</h2>
              <p className="text-slate-400 text-sm mb-6">AI is uncertain. Please select for: <strong>{reviewingExpense.description}</strong></p>
              <div className="grid grid-cols-2 gap-3 mb-6">{CATEGORIES.map((cat) => (<button key={cat} onClick={() => updateCategory(reviewingExpense.id, cat)} className={`p-4 rounded-2xl border text-sm font-semibold transition-all ${reviewingExpense.category === cat ? 'bg-primary-500 border-primary-400 text-white' : 'bg-slate-800 border-slate-700 text-slate-300'}`}>{cat}</button>))}</div>
              <button onClick={() => setReviewingExpense(null)} className="w-full py-2 text-slate-500 text-sm">Cancel</button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default App;
