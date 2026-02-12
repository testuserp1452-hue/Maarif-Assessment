// Test script to verify the backend endpoint is working
// Run this with: node test-backend-endpoint.js

const http = require('http');

console.log('Testing backend endpoint...\n');

// Test 1: Check if backend is running
console.log('Test 1: Checking if backend is running...');
const options1 = {
  hostname: 'localhost',
  port: 5000,
  path: '/api/admin/stats',
  method: 'GET',
  headers: {
    'Authorization': 'Bearer YOUR_TOKEN_HERE' // Replace with actual token
  }
};

const req1 = http.request(options1, (res) => {
  console.log(`Status Code: ${res.statusCode}`);
  
  let data = '';
  res.on('data', (chunk) => {
    data += chunk;
  });
  
  res.on('end', () => {
    if (res.statusCode === 200) {
      console.log('✅ Backend is running!\n');
      
      // Test 2: Check the new endpoint
      console.log('Test 2: Checking subject-wise-assignment-report endpoint...');
      const options2 = {
        hostname: 'localhost',
        port: 5000,
        path: '/api/admin/subject-wise-assignment-report',
        method: 'GET',
        headers: {
          'Authorization': 'Bearer YOUR_TOKEN_HERE' // Replace with actual token
        }
      };
      
      const req2 = http.request(options2, (res2) => {
        console.log(`Status Code: ${res2.statusCode}`);
        
        let data2 = '';
        res2.on('data', (chunk) => {
          data2 += chunk;
        });
        
        res2.on('end', () => {
          if (res2.statusCode === 200) {
            console.log('✅ Endpoint is working!');
            console.log('Response preview:', data2.substring(0, 200));
          } else if (res2.statusCode === 401) {
            console.log('⚠️  Endpoint exists but requires authentication');
            console.log('   Update the token in this script and try again');
          } else {
            console.log('❌ Endpoint returned error');
            console.log('Response:', data2);
          }
        });
      });
      
      req2.on('error', (error) => {
        console.log('❌ Error connecting to endpoint:', error.message);
      });
      
      req2.end();
      
    } else {
      console.log('❌ Backend returned error');
      console.log('Response:', data);
    }
  });
});

req1.on('error', (error) => {
  console.log('❌ Cannot connect to backend!');
  console.log('Error:', error.message);
  console.log('\nMake sure:');
  console.log('1. Backend server is running (npm start in backend directory)');
  console.log('2. Server is running on port 5000');
  console.log('3. No firewall is blocking the connection');
});

req1.end();
