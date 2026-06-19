const http = require('http');
const url = require('url');
const fs = require('fs');
const path = require('path');
const https = require('https');
require('dotenv').config();

const PORT = process.env.PORT || 5000;
const WEATHER_API_KEY = process.env.WEATHER_API_KEY;
const WEATHER_API_URL = 'https://api.openweathermap.org/data/2.5/weather';
const FORECAST_API_URL = 'https://api.openweathermap.org/data/2.5/forecast';

const SEARCHES_FILE = path.join(__dirname, 'recent-searches.json');

const loadSearches = () => {
  try {
    if (fs.existsSync(SEARCHES_FILE)) {
      const data = fs.readFileSync(SEARCHES_FILE, 'utf8');
      return JSON.parse(data);
    }
  } catch (error) {
    console.error('Error loading searches:', error);
  }
  return [];
};

const saveSearches = (searches) => {
  try {
    fs.writeFileSync(SEARCHES_FILE, JSON.stringify(searches, null, 2));
  } catch (error) {
    console.error('Error saving searches:', error);
  }
};

let recentSearches = loadSearches();

const parseBody = (req) => {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => {
      body += chunk.toString();
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (error) {
        reject(error);
      }
    });
    req.on('error', reject);
  });
};

const sendJSON = (res, statusCode, data) => {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
  });
  res.end(JSON.stringify(data));
};

const sendError = (res, statusCode, message) => {
  sendJSON(res, statusCode, { error: message });
};

const fetchFromAPI = (apiUrl) => {
  return new Promise((resolve, reject) => {
    https.get(apiUrl, (response) => {
      let data = '';
      response.on('data', (chunk) => {
        data += chunk;
      });
      response.on('end', () => {
        try {
          if (response.statusCode === 200) {
            resolve(JSON.parse(data));
          } else {
            const errorData = JSON.parse(data);
            reject({
              statusCode: response.statusCode,
              message: errorData.message || 'Failed to fetch data'
            });
          }
        } catch (error) {
          reject({
            statusCode: 500,
            message: 'Error parsing data'
          });
        }
      });
    }).on('error', (error) => {
      reject({
        statusCode: 500,
        message: 'Network error: ' + error.message
      });
    });
  });
};

const handleWeatherGet = async (req, res, parsedUrl) => {
  const queryParams = new URLSearchParams(parsedUrl.search);
  const city = queryParams.get('city');
  
  if (!city) {
    return sendError(res, 400, 'City name is required');
  }
  
  try {
    const apiUrl = `${WEATHER_API_URL}?q=${encodeURIComponent(city)}&appid=${WEATHER_API_KEY}&units=metric`;
    const weatherData = await fetchFromAPI(apiUrl);
    sendJSON(res, 200, weatherData);
  } catch (error) {
    sendError(res, error.statusCode || 500, error.message);
  }
};

const handleForecastGet = async (req, res, parsedUrl) => {
  const queryParams = new URLSearchParams(parsedUrl.search);
  const city = queryParams.get('city');
  
  if (!city) {
    return sendError(res, 400, 'City name is required');
  }
  
  try {
    const apiUrl = `${FORECAST_API_URL}?q=${encodeURIComponent(city)}&appid=${WEATHER_API_KEY}&units=metric`;
    const forecastData = await fetchFromAPI(apiUrl);
    sendJSON(res, 200, forecastData);
  } catch (error) {
    sendError(res, error.statusCode || 500, error.message);
  }
};

const handleRecentSearchesGet = (req, res) => {
  sendJSON(res, 200, recentSearches);
};

const handleRecentSearchesPost = async (req, res) => {
  try {
    const body = await parseBody(req);
    const { city } = body;
    
    if (!city) {
      return sendError(res, 400, 'City name is required');
    }
    
    recentSearches = recentSearches.filter(
      item => item.toLowerCase() !== city.toLowerCase()
    );
    recentSearches.unshift(city);
    
    if (recentSearches.length > 5) {
      recentSearches = recentSearches.slice(0, 5);
    }
    
    saveSearches(recentSearches);
    sendJSON(res, 200, recentSearches);
  } catch (error) {
    sendError(res, 400, 'Invalid JSON body');
  }
};

const handleRecentSearchesDelete = (req, res) => {
  recentSearches = [];
  saveSearches(recentSearches);
  sendJSON(res, 200, { message: 'Recent searches cleared', searches: recentSearches });
};

const handleOptions = (req, res) => {
  res.writeHead(204, {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type'
  });
  res.end();
};

const handleNotFound = (req, res) => {
  sendError(res, 404, 'Route not found');
};

const server = http.createServer(async (req, res) => {
  const parsedUrl = url.parse(req.url, true);
  const method = req.method;
  const pathname = parsedUrl.pathname;
  
  console.log(`${method} ${pathname}`);
  
  if (method === 'OPTIONS') {
    return handleOptions(req, res);
  }
  
  try {
    if (method === 'GET' && pathname === '/api/weather') {
      await handleWeatherGet(req, res, parsedUrl);
    }
    else if (method === 'GET' && pathname === '/api/forecast') {
      await handleForecastGet(req, res, parsedUrl);
    }
    else if (method === 'GET' && pathname === '/api/recent-searches') {
      handleRecentSearchesGet(req, res);
    }
    else if (method === 'POST' && pathname === '/api/recent-searches') {
      await handleRecentSearchesPost(req, res);
    }
    else if (method === 'DELETE' && pathname === '/api/recent-searches') {
      handleRecentSearchesDelete(req, res);
    }
    else {
      handleNotFound(req, res);
    }
  } catch (error) {
    console.error('Server error:', error);
    sendError(res, 500, 'Internal server error');
  }
});

server.listen(PORT, () => {
  console.log(`🚀 Weather Backend Server Running`);
  console.log(`📡 http://localhost:${PORT}`);
  console.log(`🔑 Weather API: ${WEATHER_API_KEY ? '✓ Configured' : '✗ Missing'}`);
  console.log(`📋 Available endpoints:`);
  console.log(`   GET    /api/weather?city={city}`);
  console.log(`   GET    /api/forecast?city={city}`);
  console.log(`   GET    /api/recent-searches`);
  console.log(`   POST   /api/recent-searches`);
  console.log(`   DELETE /api/recent-searches`);
  console.log(`\n✨ Server ready!`);
});

process.on('SIGTERM', () => {
  console.log('SIGTERM received, closing server...');
  server.close(() => {
    console.log('Server closed');
    process.exit(0);
  });
});