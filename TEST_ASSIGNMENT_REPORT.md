# Testing the Assignment Report

## Quick Test Checklist:

### 1. Backend Server
- [ ] Backend server is running
- [ ] No errors in backend console
- [ ] New endpoint is registered

### 2. Frontend Build
- [ ] Frontend is compiled without errors
- [ ] No TypeScript errors
- [ ] Component is properly imported

### 3. Navigation
- [ ] REPORTS menu is visible in sidebar
- [ ] REPORTS menu expands when clicked
- [ ] ASSIGNMENTS option is visible in dropdown
- [ ] Clicking ASSIGNMENTS loads the report

### 4. Report Functionality
- [ ] Report loads without errors
- [ ] Summary statistics are displayed
- [ ] Filter dropdowns are populated
- [ ] Table shows assignment data
- [ ] Export CSV button works

## Manual Testing Steps:

### Step 1: Verify Backend Endpoint
Open your browser and navigate to (while logged in as admin):
```
http://localhost:5000/api/admin/subject-wise-assignment-report
```

Expected result: JSON response with assignment data

### Step 2: Check Browser Console
1. Open browser DevTools (F12)
2. Go to Console tab
3. Navigate to Admin Dashboard
4. Click REPORTS → ASSIGNMENTS
5. Check for any errors in console

### Step 3: Test Filters
1. Select a subject from dropdown
2. Verify table updates
3. Select a grade from dropdown
4. Verify table updates
5. Select a school from dropdown
6. Verify table updates

### Step 4: Test Export
1. Click "Export CSV" button
2. Verify CSV file downloads
3. Open CSV file
4. Verify data is correct

## Common Issues and Solutions:

### Issue 1: "ASSIGNMENTS" not visible in menu
**Solution**: 
- Restart backend server
- Clear browser cache
- Hard refresh (Ctrl+Shift+R)

### Issue 2: Report shows "No assignments found"
**Possible causes**:
- No assignments in database
- Filters are too restrictive
- Database connection issue

**Solution**:
- Check database has assignment data
- Reset all filters to "All"
- Check backend console for errors

### Issue 3: API returns 404
**Solution**:
- Verify backend server is running
- Check route is properly registered in `backend/routes/admin.js`
- Restart backend server

### Issue 4: API returns 401 Unauthorized
**Solution**:
- Verify you're logged in as admin
- Check authentication token is valid
- Try logging out and logging back in

## Database Verification:

Run these SQL queries to verify data exists:

```sql
-- Check if assignments exist
SELECT COUNT(*) FROM assignments WHERE is_active = 1;

-- Check assignment_students links
SELECT COUNT(*) FROM assignment_students;

-- Check sample assignment data
SELECT 
  a.id,
  a.name,
  s.name as subject,
  g.display_name as grade,
  COUNT(ast.student_id) as students_assigned
FROM assignments a
JOIN subjects s ON a.subject_id = s.id
JOIN grades g ON a.grade_id = g.id
LEFT JOIN assignment_students ast ON a.id = ast.assignment_id
WHERE a.is_active = 1
GROUP BY a.id, a.name, s.name, g.display_name
LIMIT 5;
```

## Expected Output:

When everything is working correctly, you should see:

1. **Summary Cards** showing:
   - Total Assignments: (number)
   - Students Assigned: (number)
   - Students Completed: (number)

2. **Filter Dropdowns** with:
   - All subjects from your database
   - All grades (1-12)
   - All schools from your database

3. **Data Table** with columns:
   - Assignment Name
   - Grade
   - Mode
   - Questions
   - Time
   - Assigned
   - Completed
   - Progress

4. **Export Button** that downloads a CSV file

## Success Criteria:

✅ Report is accessible from REPORTS → ASSIGNMENTS
✅ Data loads without errors
✅ Filters work correctly
✅ Export CSV works
✅ No console errors
✅ Responsive design works on different screen sizes
