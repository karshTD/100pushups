import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const isProd = process.env.NODE_ENV === 'production';

function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

interface MealLookupResult {
  name: string;
  protein: number;
  calories: number;
  carbs: number;
  fat: number;
  servingNote: string;
}

async function lookupMealNutrition(mealDescription: string): Promise<MealLookupResult> {
  const ai = createGeminiClient();
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Estimate the nutritional values (protein in grams, total calories in kcal, carbohydrates in grams, and fat in grams) for this meal: "${mealDescription}". Use standard USDA / realistic restaurant portion sizes if quantity is not specified.`,
    config: {
      systemInstruction:
        'You are a precise sports nutritionist. Return accurate, realistic USDA-aligned estimates for protein (g), calories (kcal), carbs (g), and fat (g) as integers for the meal described. Keep the normalized meal name concise (under 45 characters) and provide a brief serving assumption (e.g. "1 standard bowl (~420g)").',
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          name: {
            type: Type.STRING,
            description: 'Clean, concise display name of the meal.',
          },
          protein: {
            type: Type.INTEGER,
            description: 'Estimated grams of protein (non-negative integer).',
          },
          calories: {
            type: Type.INTEGER,
            description: 'Estimated total calories in kcal (non-negative integer).',
          },
          carbs: {
            type: Type.INTEGER,
            description: 'Estimated grams of carbohydrates (non-negative integer).',
          },
          fat: {
            type: Type.INTEGER,
            description: 'Estimated grams of fat (non-negative integer).',
          },
          servingNote: {
            type: Type.STRING,
            description: 'Brief portion or serving size assumption.',
          },
        },
        required: ['name', 'protein', 'calories', 'carbs', 'fat', 'servingNote'],
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('Empty nutrition lookup response.');
  }

  const parsed = JSON.parse(rawText) as Partial<MealLookupResult>;
  const protein = Number(parsed.protein);
  const calories = Number(parsed.calories);
  const carbs = Number(parsed.carbs ?? 0);
  const fat = Number(parsed.fat ?? 0);

  if (
    !Number.isFinite(protein) ||
    !Number.isFinite(calories) ||
    !Number.isFinite(carbs) ||
    !Number.isFinite(fat) ||
    protein < 0 ||
    calories < 0 ||
    carbs < 0 ||
    fat < 0
  ) {
    throw new Error('Invalid nutrition values returned by lookup.');
  }

  return {
    name:
      typeof parsed.name === 'string' && parsed.name.trim()
        ? parsed.name.trim().slice(0, 80)
        : mealDescription.slice(0, 80),
    protein: Math.min(400, Math.max(0, Math.round(protein))),
    calories: Math.min(6000, Math.max(0, Math.round(calories))),
    carbs: Math.min(800, Math.max(0, Math.round(carbs))),
    fat: Math.min(300, Math.max(0, Math.round(fat))),
    servingNote:
      typeof parsed.servingNote === 'string' && parsed.servingNote.trim()
        ? parsed.servingNote.trim().slice(0, 100)
        : 'Standard serving',
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '16kb' }));

  app.post('/api/lookup-meal', async (req, res) => {
    const rawMeal = req.body?.meal;
    if (typeof rawMeal !== 'string') {
      res.status(400).json({ error: 'Please enter a meal description.' });
      return;
    }

    const meal = rawMeal.trim();
    if (meal.length < 2) {
      res.status(400).json({ error: 'Meal description is too short.' });
      return;
    }
    if (meal.length > 200) {
      res.status(400).json({ error: 'Meal description must be 200 characters or fewer.' });
      return;
    }

    try {
      const result = await lookupMealNutrition(meal);
      res.json(result);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Unable to look up meal nutrition right now.';
      console.error('Meal lookup error:', message);
      const isMissingKey = message.includes('GEMINI_API_KEY');
      res.status(isMissingKey ? 503 : 502).json({
        error: isMissingKey
          ? 'Nutrition lookup service is not configured yet. Please check your Gemini API key in Settings > Secrets.'
          : 'Could not look up nutrition for that meal. Please try again.',
      });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`100pushups server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
