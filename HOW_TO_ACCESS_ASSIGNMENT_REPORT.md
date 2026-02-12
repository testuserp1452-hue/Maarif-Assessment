# How to Access the Subject-wise Assignment Report

## Steps to View the Report:

1. **Login to Admin Dashboard**
   - Navigate to the admin dashboard
   - You should see the sidebar on the left

2. **Open the REPORTS Menu**
   - Look for "REPORTS" in the left sidebar
   - Click on "REPORTS" to expand the dropdown menu
   - You should see a chevron icon (▼) indicating it can be expanded

3. **Click on ASSIGNMENTS**
   - Once the REPORTS menu is expanded, you'll see several options:
     - GROWTH
     - COMPETENCIES
     - ASSIGNMENTS (← This is the new report)
   - Click on "ASSIGNMENTS"

4. **View the Report**
   - The Subject-wise Assignment Report will load
   - You'll see:
     - Summary statistics at the top
     - Filter options (Subject, Grade, School)
     - Detailed table with all assignments
     - Export CSV button

## Troubleshooting:

### If the REPORTS menu doesn't expand:
- Make sure you're logged in as an admin
- Try refreshing the page
- Check browser console for any errors (F12 → Console tab)

### If the ASSIGNMENTS option is not visible:
1. Make sure the backend server is running
2. Clear browser cache and refresh
3. Check if you're using the latest code

### If you see a blank page after clicking ASSIGNMENTS:
1. Open browser console (F12)
2. Check for any error messages
3. Verify the API endpoint is accessible:
   - Open: `http://localhost:5000/api/admin/subject-wise-assignment-report`
   - You should see JSON data (if logged in)

## Backend Server Restart Required:

Since we added a new API endpoint, you need to restart the backend server:

```bash
# Stop the current server (Ctrl+C)
# Then restart it
cd backend
npm start
```

## Visual Guide:

```
Sidebar Menu Structure:
├── DASHBOARD
├── CONFIG ▼
│   ├── SCHOOLS
│   ├── STUDENTS
│   ├── GRADES
│   ├── SUBJECTS
│   └── COMPETENCIES
├── QUESTIONS
├── ASSESSMENTS
├── REPORTS ▼              ← Click here to expand
│   ├── GROWTH
│   ├── COMPETENCIES
│   └── ASSIGNMENTS        ← Then click here
└── SSO SETTINGS
```

## Features Available in the Report:

1. **Filters**:
   - Filter by Subject (English, Maths, Science)
   - Filter by Grade (Grade 1-12)
   - Filter by School (All Schools or specific school)

2. **Data Display**:
   - Assignment name and description
   - Grade level
   - Assignment mode (Adaptive/Standard)
   - Number of questions
   - Time limit
   - Students assigned
   - Students completed
   - Completion progress bar

3. **Export**:
   - Click "Export CSV" button to download the report

## API Endpoint Details:

**Endpoint**: `GET /api/admin/subject-wise-assignment-report`

**Query Parameters** (all optional):
- `subjectId`: Filter by subject ID
- `gradeId`: Filter by grade ID
- `schoolId`: Filter by school ID

**Example**:
```
/api/admin/subject-wise-assignment-report?subjectId=1&gradeId=5
```

This will show all English (subject 1) assignments for Grade 5.
