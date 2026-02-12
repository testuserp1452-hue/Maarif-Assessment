# Subject-wise Charts Implementation

## Overview
Added two pie chart components to display subject-wise statistics in the Admin Dashboard, matching the design shown in the reference image.

## Components Created

### 1. SubjectWiseQuestionCount
- **Location**: `src/components/SubjectWiseQuestionCount.tsx`
- **Purpose**: Displays a donut chart showing the distribution of questions across subjects
- **Data Source**: `stats.subjectDistribution` from the admin stats API
- **Features**:
  - Donut-style pie chart with color-coded segments
  - Legend showing subject names and question counts
  - Hover tooltips for better interactivity
  - Empty state handling when no data is available
  - Larger font size (text-xl) for counts to match reference design

### 2. SubjectWiseAssessmentCount
- **Location**: `src/components/SubjectWiseAssessmentCount.tsx`
- **Purpose**: Displays a donut chart showing the distribution of assignments (assessment templates) across subjects
- **Data Source**: `stats.subjectAssessmentCounts` from the admin stats API
- **What it counts**: Active assignments/assessment templates per subject (from the `assignments` table)
- **Features**:
  - Donut-style pie chart with color-coded segments
  - Legend showing subject names and assignment counts
  - Hover tooltips for better interactivity
  - Empty state handling when no data is available
  - Larger font size (text-xl) for counts to match reference design

## Backend Changes

### Updated Files
1. **backend/controllers/adminController.js**
   - Added query to fetch subject-wise assignment counts
   - Updated `getAdminStats` function to include `subjectAssessmentCounts` in response
   - Query counts distinct active assignments per subject from the `assignments` table

### API Response Structure
```javascript
{
  // Existing fields...
  subjectDistribution: [
    {
      id: number,
      name: string,
      question_count: number
    }
  ],
  subjectAssessmentCounts: [
    {
      id: number,
      name: string,
      assessment_count: number  // Count of active assignments per subject
    }
  ]
}
```

## Frontend Changes

### Updated Files
1. **src/types/index.ts**
   - Added `subjectAssessmentCounts` field to `AdminStats` interface

2. **src/pages/AdminDashboard.tsx**
   - Imported the two new chart components
   - Added a responsive grid section to display both charts side by side
   - Charts are conditionally rendered when data is available

## Display Location
The charts are displayed in the Admin Dashboard under the "DASHBOARD" tab, after the "Student Distribution by Grade" section. They appear in a 2-column grid layout on larger screens (lg:grid-cols-2) and stack vertically on smaller screens.

## Color Scheme
Both charts use the same color palette for consistency:
- Purple (#8b5cf6) - First subject (typically English)
- Cyan (#06b6d4) - Second subject (typically Maths)
- Orange (#f59e0b) - Third subject (typically Science)

## Data Fetching Details

### Question Count Query
```sql
SELECT 
  s.id,
  s.name,
  COUNT(q.id) as question_count
FROM subjects s
LEFT JOIN questions q ON s.id = q.subject_id
GROUP BY s.id, s.name
ORDER BY s.name
```
Counts all questions linked to each subject via the `questions` table.

### Assessment Count Query
```sql
SELECT 
  s.id,
  s.name,
  COUNT(DISTINCT a.id) as assessment_count
FROM subjects s
LEFT JOIN assignments a ON s.id = a.subject_id AND a.is_active = 1
GROUP BY s.id, s.name
ORDER BY s.name
```
Counts all active assignments (assessment templates) for each subject via the `assignments` table. This represents how many different assessments have been created/configured for each subject.

## Styling Details
- Card background: White with rounded corners (rounded-xl)
- Border: 2px gray border (border-2 border-gray-200)
- Icon: Purple colored (text-purple-600)
- Count font: Extra large and bold (text-xl font-bold)
- Legend dots: Small circles (w-3 h-3) matching segment colors
- Spacing: Consistent gap-8 between chart and legend

## Usage
The charts automatically populate with data when the admin dashboard loads. No additional configuration is required. If no data is available, an empty state message is displayed.

## Important Notes
- "Assessment Count" refers to the number of assignment templates (from the `assignments` table), not completed student assessments
- Only active assignments (`is_active = 1`) are counted
- The data represents the distribution of assessment templates across different subjects

