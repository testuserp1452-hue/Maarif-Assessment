# Subject-wise Assignment Report Implementation

## Overview
Created a comprehensive report that shows subject-wise assignments assigned to specific schools and grades, with filtering capabilities and export functionality.

## Features

### 1. Filtering Options
- **By Subject**: Filter assignments by specific subject (English, Maths, Science, etc.)
- **By Grade**: Filter assignments by grade level (Grade 1-12)
- **By School**: Filter assignments by specific school
- **All Schools**: View assignments across all schools

### 2. Report Data
For each assignment, the report shows:
- Assignment name and description
- Grade level
- Assignment mode (Adaptive/Standard)
- Number of questions
- Time limit
- Number of students assigned
- Number of students completed
- Completion progress (percentage and visual progress bar)

### 3. Summary Statistics
- Total number of assignments
- Total students assigned
- Total students completed

### 4. Export Functionality
- Export report data to CSV format
- Includes all visible data based on current filters
- Filename includes date for easy tracking

## Backend Implementation

### New API Endpoint
**Route**: `GET /api/admin/subject-wise-assignment-report`

**Query Parameters**:
- `subjectId` (optional): Filter by subject ID
- `gradeId` (optional): Filter by grade ID
- `schoolId` (optional): Filter by school ID

**Response Structure**:
```json
{
  "success": true,
  "data": [
    {
      "subjectId": 1,
      "subjectName": "English",
      "assignments": [
        {
          "assignment_id": 1,
          "assignment_name": "English Standard Assessment 2022 BOY Grade 1",
          "description": null,
          "assignment_mode": "Standard",
          "grade_name": "Grade 1",
          "grade_level": 1,
          "total_questions": 10,
          "time_limit_minutes": 30,
          "difficulty_level": 225,
          "assessment_period": "BOY",
          "year": 2022,
          "start_date": "2022-01-01",
          "end_date": null,
          "students_assigned": 50,
          "students_completed": 35
        }
      ]
    }
  ],
  "totalAssignments": 96,
  "filters": {
    "subjectId": null,
    "gradeId": null,
    "schoolId": null
  }
}
```

### Database Query
The endpoint joins the following tables:
- `assignments`: Assignment templates
- `subjects`: Subject information
- `grades`: Grade information
- `assignment_students`: Links assignments to students
- `users`: Student information (for school filtering)

### Files Modified

1. **backend/controllers/adminController.js**
   - Added `getSubjectWiseAssignmentReport` function
   - Implements dynamic filtering based on query parameters
   - Groups assignments by subject
   - Calculates assignment and completion statistics

2. **backend/routes/admin.js**
   - Added route for `/subject-wise-assignment-report`
   - Imported `getSubjectWiseAssignmentReport` controller

## Frontend Implementation

### New Component
**File**: `src/components/SubjectWiseAssignmentReport.tsx`

**Features**:
- Responsive table layout
- Filter dropdowns for subject, grade, and school
- Summary statistics cards
- Progress bars for completion tracking
- Color-coded badges for assignment modes
- CSV export functionality
- Empty state handling

### Integration with Admin Dashboard

**Files Modified**:
1. **src/pages/AdminDashboard.tsx**
   - Added 'assignment-report' to activeTab type
   - Imported SubjectWiseAssignmentReport component
   - Added menu item in Reports dropdown
   - Added tab content section

**Menu Location**: 
- Sidebar → REPORTS → ASSIGNMENTS

## UI/UX Features

### Visual Elements
- **Summary Cards**: Display total assignments, students assigned, and students completed
- **Filter Section**: Three dropdown filters for easy data filtering
- **Data Table**: Comprehensive table with all assignment details
- **Progress Bars**: Visual representation of completion rates
  - Green (≥75%): High completion
  - Yellow (50-74%): Medium completion
  - Orange (25-49%): Low completion
  - Red (<25%): Very low completion
- **Badges**: Color-coded badges for assignment modes and grades
- **Icons**: Intuitive icons for different data types

### Export Feature
- CSV export button in header
- Exports all visible data based on current filters
- Includes headers for easy data analysis
- Filename format: `subject-wise-assignment-report-YYYY-MM-DD.csv`

## Use Cases

1. **Track Assignment Distribution**
   - See which subjects have the most assignments
   - Identify grade levels with fewer assignments

2. **Monitor Completion Rates**
   - Track student progress across assignments
   - Identify assignments with low completion rates

3. **School-Specific Reports**
   - Filter by school to see school-specific data
   - Compare assignment distribution across schools

4. **Subject-Specific Analysis**
   - Focus on specific subject areas
   - Analyze assignment patterns per subject

5. **Grade-Level Insights**
   - View assignments for specific grade levels
   - Ensure balanced assignment distribution

## Data Flow

1. User selects filters (subject, grade, school)
2. Frontend makes API call with query parameters
3. Backend queries database with filters
4. Data is grouped by subject
5. Statistics are calculated
6. Response is sent to frontend
7. Component renders data in table format
8. User can export data to CSV

## Security
- All routes require authentication (`authenticateToken`)
- Admin-only access (`adminOnly` middleware)
- Query parameters are validated and sanitized

## Performance Considerations
- Uses LEFT JOIN to include subjects with no assignments
- Groups data by subject for efficient rendering
- Filters are applied at database level for optimal performance
- School filtering uses HAVING clause to filter after aggregation

## Future Enhancements
- Add date range filtering
- Include assignment creation date
- Add sorting options for table columns
- Implement pagination for large datasets
- Add charts/graphs for visual analysis
- Include assignment difficulty distribution
