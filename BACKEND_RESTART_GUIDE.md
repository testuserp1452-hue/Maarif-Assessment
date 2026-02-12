# Backend Server Restart Guide

## The Problem
You're getting an HTML response instead of JSON because the backend server hasn't loaded the new route yet.

## Solution: Restart Backend Server

### Step 1: Stop the Backend Server
In your terminal where the backend is running:
- Press `Ctrl + C` (Windows/Linux) or `Cmd + C` (Mac)
- Wait for the server to fully stop

### Step 2: Start the Backend Server
```bash
# Navigate to backend directory (if not already there)
cd backend

# Start the server
npm start
```

### Step 3: Verify Server Started
You should see output like:
```
Server running on port 5000
Connected to database
```

## Verification Steps

### Test 1: Check if Backend is Running
Open your browser and go to:
```
http://localhost:5000/api/admin/stats
```
- If you see JSON data → Backend is running ✅
- If you see "Cannot GET" or HTML → Backend is not running ❌

### Test 2: Check the New Endpoint
Open your browser and go to:
```
http://localhost:5000/api/admin/subject-wise-assignment-report
```
- If you see JSON data (even if empty) → Route is working ✅
- If you see HTML or 404 → Route not loaded ❌

### Test 3: Check Browser Console
1. Open your app in browser
2. Press F12 to open DevTools
3. Go to Console tab
4. Look for the log messages:
   - "Loading report with filters: ..."
   - "Report data received: ..."
5. Check Network tab:
   - Look for the request to `subject-wise-assignment-report`
   - Check the response (should be JSON, not HTML)

## If Still Not Working

### Option 1: Hard Restart
```bash
# Kill any node processes
# Windows:
taskkill /F /IM node.exe

# Mac/Linux:
killall node

# Then start again
cd backend
npm start
```

### Option 2: Check Port
Make sure port 5000 is not being used by another process:
```bash
# Windows:
netstat -ano | findstr :5000

# Mac/Linux:
lsof -i :5000
```

### Option 3: Check Environment
Make sure your `.env` file in backend directory has:
```
PORT=5000
```

### Option 4: Reinstall Dependencies
```bash
cd backend
rm -rf node_modules
npm install
npm start
```

## Expected Console Output

When the backend starts correctly, you should see:
```
> backend@1.0.0 start
> node server.js

Server running on port 5000
Database connected successfully
```

## Testing the Fix

After restarting the backend:

1. **Clear Browser Cache**
   - Press Ctrl+Shift+Delete
   - Clear cached images and files
   - Or do a hard refresh: Ctrl+Shift+R

2. **Reload the Page**
   - Go to your admin dashboard
   - Scroll down to the report section

3. **Check Console**
   - Should see: "Loading report with filters: ..."
   - Should see: "Report data received: ..."
   - Should NOT see: "Failed to load report data"

## Success Indicators

✅ Backend console shows "Server running on port 5000"
✅ Browser console shows "Report data received"
✅ No HTML errors in console
✅ Report section shows data or "No assignments found"
✅ Filter dropdowns are populated

## Still Having Issues?

If you've restarted the backend and still see the error:

1. **Check the exact error in browser console**
   - Look for the full error message
   - Check the Network tab for the failed request
   - Look at the Response tab to see what was returned

2. **Verify the route file**
   - Open `backend/routes/admin.js`
   - Confirm line 63 has: `router.get('/subject-wise-assignment-report', getSubjectWiseAssignmentReport);`

3. **Verify the controller**
   - Open `backend/controllers/adminController.js`
   - Search for `export const getSubjectWiseAssignmentReport`
   - Confirm the function exists

4. **Check imports**
   - In `backend/routes/admin.js`
   - Confirm `getSubjectWiseAssignmentReport` is in the import list

## Alternative: Use npm run dev (if available)
If you have nodemon installed:
```bash
cd backend
npm run dev
```
This will auto-restart on file changes.
