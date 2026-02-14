import {
  RiskRequest,
  RiskAssessment,
  WeatherDataPoint,
  ForecastDataPoint,
  CROP_MULTIPLIERS,
  CropType,
  SoilType,
  PlantingSuggestion,
  NDVIPoint
} from '../types';

import OpenAI from "openai";

const groq = new OpenAI({
  apiKey: process.env.GROQ_API_KEY || "",
  dangerouslyAllowBrowser: true,
  baseURL: "https://api.groq.com/openai/v1",
});

export const calculateRisk = async (req: RiskRequest): Promise<RiskAssessment> => {
  const { latitude, longitude, cropType, soilType } = req;

  const [historical, forecast] = await Promise.all([
    fetchHistoricalWeather(latitude, longitude),
    fetchForecastWeather(latitude, longitude)
  ]);

  const historicalNdvi = generateHistoricalNdvi(historical.map(h => h.date));
  const latestNdvi = historicalNdvi[historicalNdvi.length - 1]?.value || 0.5;

  const avgMaxTemp = historical.reduce((acc, d) => acc + d.maxTemp, 0) / historical.length;
  const forecastHeatWaves = forecast.filter(f => f.temp > 35).length;
  const baseHeat = Math.min(Math.max((avgMaxTemp - 15) / 25, 0), 1);
  const heatStress = Math.min(baseHeat + (forecastHeatWaves * 0.1), 1);

  const totalRain = historical.reduce((acc, d) => acc + d.precipitation, 0);
  const droughtIndex = Math.min(Math.max((100 - totalRain) / 100, 0), 1);

  const vegetationStress = Math.min(Math.max((0.8 - latestNdvi) / 0.6, 0), 1);

  let rawScore = (0.4 * heatStress) + (0.35 * droughtIndex) + (0.25 * vegetationStress);
  const multiplier = CROP_MULTIPLIERS[cropType];
  const finalScore = Math.min(Math.round(rawScore * 100 * multiplier), 100);

  let category: RiskAssessment['category'] = 'Low';
  if (finalScore > 75) category = 'Severe';
  else if (finalScore > 50) category = 'High';
  else if (finalScore > 25) category = 'Moderate';

  const [aiExplanation, baseSuggestions] = await Promise.all([
    generateAIExplanation(cropType, soilType, finalScore, { heatStress, droughtIndex, vegetationStress }, latestNdvi),
    generatePlantingSuggestions(latitude, longitude, soilType, historical, forecast)
  ]);

  const plantingSuggestions = await Promise.all(
    baseSuggestions.map(async (suggestion) => {
      const images = await fetchPlantImages(suggestion.crop);
      return { ...suggestion, imageUrl: images?.[0] || null };
    })
  );

  return {
    score: finalScore,
    category,
    indices: {
      heatStress: Number(heatStress.toFixed(2)),
      droughtIndex: Number(droughtIndex.toFixed(2)),
      vegetationStress: Number(vegetationStress.toFixed(2))
    },
    ndvi: Number(latestNdvi.toFixed(2)),
    historicalData: historical,
    historicalNdvi,
    forecast,
    aiExplanation,
    plantingSuggestions,
    timestamp: new Date().toISOString()
  };
};

function generateHistoricalNdvi(dates: string[]): NDVIPoint[] {
  let currentVal = Math.random() * (0.7 - 0.4) + 0.4;
  return dates.map(date => {
    const change = (Math.random() - 0.5) * 0.05;
    currentVal = Math.max(0.2, Math.min(0.85, currentVal + change));
    return { date, value: Number(currentVal.toFixed(3)) };
  });
}

// ---------------- AI EXPLANATIONS ----------------

async function generateAIExplanation(
  crop: CropType,
  soil: SoilType,
  score: number,
  indices: { heatStress: number; droughtIndex: number; vegetationStress: number },
  ndvi: number
): Promise<string> {

  if (!process.env.GROQ_API_KEY) {
    return `Analysis for ${crop} in ${soil} soil indicates a ${score}/100 risk level. Moisture management is important.`;
  }

  try {
    const response = await groq.chat.completions.create({
      model: "meta-llama/llama-4-scout-17b-16e-instruct",
      messages: [
        { role: "system", content: "You are an agricultural climate risk expert." },
        {
          role: "user",
          content: `
Generate a 2-3 sentence professional climate risk explanation for a farmer growing ${crop} in ${soil} soil.

Risk Score: ${score}/100
Heat Stress: ${indices.heatStress}
Drought Index: ${indices.droughtIndex}
Vegetation Stress: ${indices.vegetationStress}
NDVI: ${ndvi}
`
        }
      ],
      temperature: 0.6
    });

    return response.choices[0]?.message?.content || "AI insights unavailable.";
  } catch (error) {
    console.error("AI Explanation Error:", error);
    return "Insights unavailable.";
  }
}

// ---------------- PLANTING SUGGESTIONS ----------------

async function generatePlantingSuggestions(
  lat: number,
  lon: number,
  soil: SoilType,
  historical: WeatherDataPoint[],
  forecast: ForecastDataPoint[]
): Promise<PlantingSuggestion[]> {

  if (!process.env.GROQ_API_KEY) {
    return [
      { crop: 'Radishes', suitability: 'High', reason: 'Fast-growing and climate adaptable.' },
      { crop: 'Carrots', suitability: 'Medium', reason: `Performs well in ${soil} soil.` }
    ];
  }

  try {
    const response = await groq.chat.completions.create({
      model: "meta-llama/llama-4-scout-17b-16e-instruct",
      messages: [
        { role: "system", content: "Return ONLY valid JSON array. No markdown. No explanation." },
        {
          role: "user",
          content: `
Suggest 3 crops suitable for planting at:
Latitude: ${lat}
Longitude: ${lon}
Soil: ${soil}

Return format:
[
  { "crop": "", "suitability": "High or Medium", "reason": "" }
]
`
        }
      ],
      temperature: 0.5
    });

    const content = response.choices[0]?.message?.content || "[]";
    return JSON.parse(content);
  } catch (error) {
    console.error("Suggestions Error:", error);
    return [];
  }
}

// ---------------- PLANT IMAGES ----------------

async function fetchPlantImages(plantName: string): Promise<string[]> {
  try {
    // Search for pages matching the plant name
    const searchRes = await fetch(
      `https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&list=search&srsearch=${encodeURIComponent(plantName)}`
    );
    const searchJson = await searchRes.json();
    const searchResults = searchJson.query.search;

    if (!searchResults.length) {
      return [`https://via.placeholder.com/400?text=${encodeURIComponent(plantName)}`];
    }

    // Take first result title
    const title = searchResults[0].title;

    // Get the main image for that page
    const pageRes = await fetch(
      `https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&prop=pageimages&piprop=original&titles=${encodeURIComponent(title)}`
    );
    const pageJson = await pageRes.json();
    const pages = pageJson.query.pages;

    const images: string[] = [];
    Object.values(pages).forEach((page: any) => {
      if (page.original && page.original.source) images.push(page.original.source);
    });

    if (!images.length) {
      return [`https://via.placeholder.com/400?text=${encodeURIComponent(plantName)}`];
    }

    return images;
  } catch (err) {
    console.error("Wikimedia Image Fetch Error:", err);
    return [`https://via.placeholder.com/400?text=${encodeURIComponent(plantName)}`];
  }
}

// ---------------- WEATHER DATA ----------------

async function fetchHistoricalWeather(lat: number, lon: number): Promise<WeatherDataPoint[]> {
  const end = new Date();
  const start = new Date();
  start.setDate(end.getDate() - 30);

  const startStr = start.toISOString().split('T')[0];
  const endStr = end.toISOString().split('T')[0];

  const url = `https://archive-api.open-meteo.com/v1/archive?latitude=${lat}&longitude=${lon}&start_date=${startStr}&end_date=${endStr}&daily=temperature_2m_max,precipitation_sum&timezone=auto`;

  const response = await fetch(url);
  const data = await response.json();
  if (!data.daily) return [];

  return data.daily.time.map((time: string, i: number) => ({
    date: time,
    maxTemp: data.daily.temperature_2m_max[i],
    precipitation: data.daily.precipitation_sum[i]
  }));
}

async function fetchForecastWeather(lat: number, lon: number): Promise<ForecastDataPoint[]> {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=temperature_2m_max,weathercode&timezone=auto`;

  const response = await fetch(url);
  const data = await response.json();
  if (!data.daily) return [];

  return data.daily.time.map((time: string, i: number) => ({
    date: time,
    temp: data.daily.temperature_2m_max[i],
    condition: getWeatherCondition(data.daily.weathercode[i])
  }));
}

function getWeatherCondition(code: number): string {
  if (code === 0) return 'Clear';
  if (code <= 3) return 'Partly Cloudy';
  if (code <= 48) return 'Fog';
  if (code <= 67) return 'Rain';
  if (code <= 77) return 'Snow';
  return 'Stormy';
}