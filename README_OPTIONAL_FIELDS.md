# Optional Fields - Complete Guide

## Overview
This document provides a complete reference for the 4 optional fields in the question creation system.

## The 4 Optional Fields

1. **Standard Focus** - Sub-parameter/focus area within the standard
2. **Content Focus** - Content focus description for DOK level
3. **Feedback Correct** - Message shown when student answers correctly
4. **Feedback Incorrect** - Message shown when student answers incorrectly

## Quick Links

- **Quick Start**: `QUICK_START.md` - Test in 2 minutes
- **Field Names**: `FIELD_NAMES_MAPPING.md` - Complete field name reference
- **Testing**: `TEST_OPTIONAL_FIELDS.md` - Detailed testing guide
- **Verification**: `TEST_FIELD_NAMES.md` - Verify field names are correct
- **Data Flow**: `DATA_FLOW_DIAGRAM.md` - How data flows through the system
- **SQL Queries**: `VERIFY_OPTIONAL_FIELDS.sql` - Database verification
- **What's New**: `WHATS_NEW.md` - Recent changes and features

## Current Status

### ✅ What's Working
- Field names are correctly configured throughout the system
- Frontend uses camelCase (standardFocus, contentFocus, etc.)
- Backend uses camelCase for JavaScript
- Database uses snake_case (standard_focus, content_focus, etc.)
- Automatic conversion between camelCase and snake_case
- Enhanced console logging for debugging
- Live preview panel shows current values
- All database columns exist and are properly typed

### 🔧 Recent Enhancements
- Added ✏️ console logs when typing in fields
- Added ✅ console logs when leaving fields (onBlur)
- Added green "Live Preview" panel that updates in real-time
- Added comprehensive debugging logs in backend
- Created detailed testing and verification guides

## How to Use

### 1. Refresh Browser
Press `Ctrl + F5` to load the latest code

### 2. Create a Question
1. Go to Admin Dashboard → Questions
2. Click "Create New Question"
3. Select Subject, Grade, and Question Type

### 3. Fill Optional Fields
The optional fields appear after selecting a Question Type:
- **Standard Focus**: e.g., "evidence", "inference", "modeling"
- **Content Focus**: Description for DOK level parameters
- **Feedback Correct**: Encouraging message for correct answers
- **Feedback Incorrect**: Constructive feedback for incorrect answers

### 4. Watch for Feedback
As you type, you'll see:
- Console logs (F12 to open console)
- Green "Live Preview" panel showing current values
- Real-time updates as you type

### 5. Save and Verify
- Click "Save Question"
- Edit the question to verify fields are populated
- Check console logs and Network tab for debugging

## Troubleshooting

### Issue: Fields are not visible
**Solution**: Make sure you selected a Question Type first. Fields only appear when questionType is set.

### Issue: Can't type in fields
**Solution**: Fields should be enabled after selecting Question Type. If grayed out, check browser console for errors.

### Issue: Data not saving
**Follow these steps:**
1. Check console logs - do you see ✏️ logs when typing?
2. Check Network tab - are fields in the POST payload?
3. Check backend logs - does backend receive the data?
4. Check database - run SQL query to verify

See `DATA_FLOW_DIAGRAM.md` for detailed troubleshooting.

### Issue: Fields empty when editing
**Possible causes:**
1. Question was created before optional fields were added (expected)
2. Data was not saved (check database)
3. API response not returning data (check Network tab)

## Field Name Reference

| Location | Field 1 | Field 2 | Field 3 | Field 4 |
|----------|---------|---------|---------|---------|
| Frontend | standardFocus | contentFocus | feedbackCorrect | feedbackIncorrect |
| API | standardFocus | contentFocus | feedbackCorrect | feedbackIncorrect |
| Backend | standardFocus | contentFocus | feedbackCorrect | feedbackIncorrect |
| Database | standard_focus | content_focus | feedback_correct | feedback_incorrect |

**Note**: Frontend/API/Backend use camelCase, Database uses snake_case. Conversion is automatic.

## Database Schema

```sql
CREATE TABLE questions (
  ...
  standard_focus VARCHAR(255) DEFAULT NULL 
    COMMENT 'Sub-parameter/focus area within the standard',
  content_focus TEXT DEFAULT NULL 
    COMMENT 'Content Focus description - parameters for DOK level',
  feedback_correct TEXT DEFAULT NULL 
    COMMENT 'Feedback message shown when student answers correctly',
  feedback_incorrect TEXT DEFAULT NULL 
    COMMENT 'Feedback message shown when student answers incorrectly',
  ...
);
```

## API Reference

### Create Question
```
POST /api/admin/questions
```

**Request Body:**
```json
{
  "standardFocus": "evidence",
  "contentFocus": "analyzing text evidence",
  "feedbackCorrect": "Great job!",
  "feedbackIncorrect": "Try again",
  ...other fields
}
```

**Response:**
```json
{
  "message": "Question created successfully",
  "question": {
    "id": 1234,
    "standardFocus": "evidence",
    "contentFocus": "analyzing text evidence",
    "feedbackCorrect": "Great job!",
    "feedbackIncorrect": "Try again",
    ...other fields
  }
}
```

### Update Question
```
PUT /api/admin/questions/:id
```

Same request/response format as create.

### Get Questions
```
GET /api/admin/questions?subjectId=1&gradeId=1
```

**Response:**
```json
{
  "questions": [
    {
      "id": 1234,
      "standardFocus": "evidence",
      "contentFocus": "analyzing text evidence",
      "feedbackCorrect": "Great job!",
      "feedbackIncorrect": "Try again",
      ...other fields
    }
  ]
}
```

## Testing Checklist

- [ ] Refresh browser (Ctrl + F5)
- [ ] Open console (F12)
- [ ] Create new question
- [ ] Select Question Type
- [ ] Type in optional fields
- [ ] See console logs (✏️)
- [ ] See green live preview panel
- [ ] Click Save
- [ ] Check Network tab payload
- [ ] Check backend terminal logs
- [ ] Edit question
- [ ] Verify fields are populated
- [ ] Run SQL query to verify database

## Support Files

All documentation files are in the `Maarif-Assessment` directory:

1. `QUICK_START.md` - 2-minute quick test
2. `WHATS_NEW.md` - Recent changes
3. `FIELD_NAMES_MAPPING.md` - Complete field name reference
4. `TEST_OPTIONAL_FIELDS.md` - Detailed testing guide
5. `TEST_FIELD_NAMES.md` - Field name verification
6. `DATA_FLOW_DIAGRAM.md` - Complete data flow
7. `VERIFY_OPTIONAL_FIELDS.sql` - SQL verification queries
8. `OPTIONAL_FIELDS_FIX_SUMMARY.md` - Technical summary

## Next Steps

1. **Start here**: Read `QUICK_START.md` and test in 2 minutes
2. **If issues**: Follow `DATA_FLOW_DIAGRAM.md` to identify where it fails
3. **Verify names**: Use `TEST_FIELD_NAMES.md` to verify field names
4. **Database**: Run queries from `VERIFY_OPTIONAL_FIELDS.sql`
5. **Report**: Share console logs, Network tab, and SQL results

## Summary

The optional fields system is fully configured and instrumented with debugging tools. All field names are correct, database columns exist, and the data flow is properly set up. The enhanced logging and live preview panel will help identify any issues quickly.
