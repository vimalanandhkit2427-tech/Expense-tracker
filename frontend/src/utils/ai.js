import { GoogleGenerativeAI } from "@google/generative-ai";

// Categories based on the research paper
export const CATEGORIES = [
  "Food & Dining",
  "Transport",
  "Utilities",
  "Shopping",
  "Entertainment",
  "Others"
];

// Rule-based categorization engine (deterministic)
export const classifyExpenseRuleBased = (description, amount) => {
  const desc = description.toLowerCase();
  
  if (desc.includes('food') || desc.includes('restaurant') || desc.includes('cafe') || desc.includes('dinner') || desc.includes('lunch') || desc.includes('breakfast') || desc.includes('swiggy') || desc.includes('zomato')) {
    return "Food & Dining";
  }
  
  if (desc.includes('uber') || desc.includes('ola') || desc.includes('metro') || desc.includes('bus') || desc.includes('petrol') || desc.includes('fuel') || desc.includes('train')) {
    return "Transport";
  }
  
  if (desc.includes('electricity') || desc.includes('water') || desc.includes('bill') || desc.includes('recharge') || desc.includes('internet') || desc.includes('wifi')) {
    return "Utilities";
  }
  
  if (desc.includes('amazon') || desc.includes('flipkart') || desc.includes('clothes') || desc.includes('shoes') || desc.includes('grocery') || desc.includes('market')) {
    return "Shopping";
  }
  
  if (desc.includes('netflix') || desc.includes('movie') || desc.includes('theatre') || desc.includes('game') || desc.includes('hotstar')) {
    return "Entertainment";
  }
  
  return "Others";
};

// AI-based categorization using Gemini
export const classifyExpenseAI = async (apiKey, description, amount) => {
  if (!apiKey) return classifyExpenseRuleBased(description, amount);
  
  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });
    
    const prompt = `Categorize this expense transaction:
    Description: "${description}"
    Amount: ${amount}
    
    Available Categories: ${CATEGORIES.join(", ")}
    
    Respond with only the category name. If unsure, respond with "Others".`;
    
    const result = await model.generateContent(prompt);
    const response = await result.response;
    const category = response.text().trim();
    
    return CATEGORIES.includes(category) ? category : "Others";
  } catch (error) {
    console.error("Gemini AI classification failed:", error);
    return classifyExpenseRuleBased(description, amount);
  }
};

// Extract amount and description from a raw message (SMS/Chat)
export const parseExpenseMessage = async (apiKey, message) => {
  // Regex fallback for simple formats like "Spent 500 on dinner" or "Rs. 200 for coffee"
  const amountRegex = /(?:rs\.?|inr|\$|amt:?)\s*(\d+(?:\.\d{1,2})?)/i;
  const match = message.match(amountRegex);
  const extractedAmount = match ? parseFloat(match[1]) : 0;

  if (!apiKey) {
    return {
      amount: extractedAmount,
      description: message.replace(amountRegex, '').trim() || "Pasted Transaction",
      category: classifyExpenseRuleBased(message, extractedAmount)
    };
  }

  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });
    
    const prompt = `Extract transaction details from this message: "${message}"
    
    Respond in JSON format:
    {
      "amount": number,
      "description": "short descriptive name",
      "category": "one of [${CATEGORIES.join(", ")}]",
      "isUncertain": boolean
    }
    
    If no amount found, set to 0. 
    Set "isUncertain" to true if you are not 100% sure about the category based on the message.
    If category is unclear, use "Others".`;
    
    const result = await model.generateContent(prompt);
    const response = await result.response;
    const text = response.text();
    
    // Clean JSON response from AI (sometimes it adds markdown blocks)
    const jsonStr = text.match(/\{[\s\S]*\}/)[0];
    return JSON.parse(jsonStr);
  } catch (error) {
    console.error("Gemini AI parsing failed:", error);
    return {
      amount: extractedAmount,
      description: message.replace(amountRegex, '').trim() || "Pasted Transaction",
      category: classifyExpenseRuleBased(message, extractedAmount)
    };
  }
};
