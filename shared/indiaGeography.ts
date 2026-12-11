export interface IndianCityPreset {
  city: string;
  district: string;
  state: string;
  lat: number;
  lng: number;
}

export const INDIA_BOUNDS = {
  minLng: 68.0,
  maxLng: 97.6,
  minLat: 6.5,
  maxLat: 37.3,
} as const;

export const INDIAN_CITIES: IndianCityPreset[] = [
  { city: 'New Delhi', district: 'New Delhi', state: 'Delhi', lat: 28.6139, lng: 77.209 },
  { city: 'Mumbai', district: 'Mumbai Suburban', state: 'Maharashtra', lat: 19.076, lng: 72.8777 },
  { city: 'Bengaluru', district: 'Bengaluru Urban', state: 'Karnataka', lat: 12.9716, lng: 77.5946 },
  { city: 'Chennai', district: 'Chennai', state: 'Tamil Nadu', lat: 13.0827, lng: 80.2707 },
  { city: 'Hyderabad', district: 'Hyderabad', state: 'Telangana', lat: 17.385, lng: 78.4867 },
  { city: 'Kolkata', district: 'Kolkata', state: 'West Bengal', lat: 22.5726, lng: 88.3639 },
  { city: 'Pune', district: 'Pune', state: 'Maharashtra', lat: 18.5204, lng: 73.8567 },
  { city: 'Ahmedabad', district: 'Ahmedabad', state: 'Gujarat', lat: 23.0225, lng: 72.5714 },
  { city: 'Jaipur', district: 'Jaipur', state: 'Rajasthan', lat: 26.9124, lng: 75.7873 },
  { city: 'Lucknow', district: 'Lucknow', state: 'Uttar Pradesh', lat: 26.8467, lng: 80.9462 },
  { city: 'Kochi', district: 'Ernakulam', state: 'Kerala', lat: 9.9312, lng: 76.2673 },
  { city: 'Bhopal', district: 'Bhopal', state: 'Madhya Pradesh', lat: 23.2599, lng: 77.4126 },
  { city: 'Patna', district: 'Patna', state: 'Bihar', lat: 25.5941, lng: 85.1376 },
  { city: 'Guwahati', district: 'Kamrup Metro', state: 'Assam', lat: 26.1445, lng: 91.7362 },
  { city: 'Chandigarh', district: 'Chandigarh', state: 'Chandigarh', lat: 30.7333, lng: 76.7794 },
  { city: 'Bhubaneswar', district: 'Khordha', state: 'Odisha', lat: 20.2961, lng: 85.8245 },
];

// Simplified geographic outline of India mainland [lng, lat] for crisp vector cartography
export const INDIA_MAINLAND_POLYGON: [number, number][] = [
  [74.3, 37.0],
  [75.8, 36.8],
  [77.6, 35.6],
  [79.1, 34.4],
  [78.9, 32.6],
  [78.0, 31.4],
  [80.1, 30.8],
  [81.0, 29.8],
  [80.2, 28.6],
  [81.8, 27.9],
  [83.9, 27.4],
  [86.7, 26.6],
  [88.1, 26.9],
  [88.8, 27.9],
  [89.0, 26.8],
  [90.2, 26.8],
  [92.0, 26.9],
  [92.7, 27.8],
  [94.9, 28.9],
  [96.6, 29.2],
  [97.4, 28.1],
  [96.1, 26.8],
  [95.3, 25.5],
  [94.5, 24.0],
  [93.3, 22.0],
  [92.7, 23.5],
  [91.4, 23.9],
  [92.1, 24.9],
  [90.0, 25.2],
  [89.1, 26.1],
  [88.2, 25.0],
  [88.9, 22.1],
  [87.6, 21.6],
  [86.9, 20.7],
  [85.8, 19.8],
  [84.4, 18.6],
  [83.2, 17.6],
  [82.2, 16.6],
  [80.9, 15.8],
  [80.1, 14.8],
  [80.3, 13.1],
  [79.9, 11.9],
  [79.8, 10.3],
  [78.9, 9.2],
  [78.1, 8.7],
  [77.5, 8.08],
  [76.8, 8.5],
  [76.2, 9.9],
  [75.7, 11.3],
  [74.9, 12.9],
  [74.4, 14.3],
  [73.8, 15.5],
  [73.3, 17.0],
  [72.8, 19.0],
  [72.7, 20.6],
  [72.6, 21.7],
  [71.6, 20.9],
  [70.3, 21.1],
  [68.9, 22.4],
  [70.1, 22.9],
  [68.5, 23.7],
  [68.8, 24.3],
  [70.8, 24.6],
  [70.3, 26.5],
  [71.0, 27.9],
  [73.1, 29.1],
  [74.2, 30.8],
  [74.6, 31.8],
  [73.9, 32.8],
  [73.6, 34.4],
  [74.3, 37.0],
];

// Major internal regional guide lines [lng, lat] for spatial orientation
export const INDIA_REGIONAL_DIVIDERS: [number, number][][] = [
  // North-Central ridge (Delhi -> Lucknow -> Patna -> Kolkata corridor)
  [
    [74.8, 30.5],
    [77.2, 28.6],
    [80.9, 26.8],
    [85.1, 25.6],
    [88.3, 22.6],
  ],
  // Western-Deccan line (Ahmedabad -> Pune -> Bengaluru -> Chennai)
  [
    [72.6, 23.0],
    [72.9, 19.1],
    [73.9, 18.5],
    [77.6, 13.0],
    [80.3, 13.1],
  ],
  // Central Spine (Jaipur -> Bhopal -> Hyderabad -> Bengaluru)
  [
    [75.8, 26.9],
    [77.4, 23.3],
    [78.5, 17.4],
    [77.6, 13.0],
  ],
];

export function isPointLikelyInIndia(lat: number, lng: number): boolean {
  return (
    lat >= INDIA_BOUNDS.minLat &&
    lat <= INDIA_BOUNDS.maxLat &&
    lng >= INDIA_BOUNDS.minLng &&
    lng <= INDIA_BOUNDS.maxLng
  );
}

export function findNearestIndianCity(lat: number, lng: number): IndianCityPreset {
  let closest = INDIAN_CITIES[0];
  let minSq = Infinity;
  for (const preset of INDIAN_CITIES) {
    const dLat = preset.lat - lat;
    const dLng = preset.lng - lng;
    const sq = dLat * dLat + dLng * dLng;
    if (sq < minSq) {
      minSq = sq;
      closest = preset;
    }
  }
  return closest;
}
