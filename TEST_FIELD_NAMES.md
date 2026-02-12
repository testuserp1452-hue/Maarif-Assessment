# Test Field Names - Verification Guide

## Purpose
This guide verifies that the exact field names are correctly used throughout the entire system.

## Field Names Reference

| Layer | Field 1 | Field 2 | Field 3 | Field 4 |
|-------|---------|---------|---------|---------|
| **Frontend State** | `standardFocus` | `contentFocus` | `feedbackCorrect` | `feedbackIncorrect` |
| **API Request** | `standardFocus` | `contentFocus` | `feedbackCorrect` | `feedbackIncorrect` |
| **Backend JS** | `standardFocus` | `contentFocus` | `feedbackCorrect` | `feedbackIncorrect` |
| **Database** | `standard_focus` | `content_focus` | `feedback_correct` | `feedback_incorrect` |

## Test 1: Frontend State (Browser Console)

### Step 1: Open browser console (F12)

### Step 2: Create a question and type in optional fields

### Step 3: Check console logs
You should see:
```
✏️ Standard Focus changed: [your text]
Current formData.standardFocus: [your text]
✅ Standard Focus onBlur - Final value: [your text]

✏️ Content Focus changed: [your text]
✅ Content Focus onBlur - Final value: [your text]

✏️ Feedback Correct changed: [your text]
✅ Feedback Correct onBlur - Final value: [your text]

✏️ Feedback Incorrect changed: [your text]
✅ Feedback Incorrect onBlur - Final value: [your text]
```

✅ **PASS**: Field names use camelCase (standardFocus, contentFocus, etc.)

## Test 2: API Request (Network Tab)

### Step 1: Open Network tab in DevTools

### Step 2: Click "Save Question"

### Step 3: Find POST request to `/api/admin/questions`

### Step 4: Click on it and check "Payload" tab

You should see JSON like:
```json
{
  "standardFocus": "your text",
  "contentFocus": "your text",
  "feedbackCorrect": "your text",
  "feedbackIncorrect": "your text",
  ...other fields
}
```

✅ **PASS**: API request uses camelCase field names

## Test 3: Backend Receives (Backend Terminal)

### Step 1: Check backend terminal after saving

You should see:
```
=== CREATE QUESTION - Optional Fields Received ===
standardFocus: your text (type: string)
contentFocus: your text (type: string)
feedbackCorrect: your text (type: string)
feedbackIncorrect: your text (type: string)
==================================================
```

✅ **PASS**: Backend receives camelCase field names

## Test 4: Database Insert (Backend Terminal)

### Step 1: Check backend terminal for INSERT log

You should see:
```
=== BEFORE INSERT - Values to Database ===
standardFocus: your text
contentFocus: your text
feedbackCorrect: your text
feedbackIncorrect: your text
==========================================
```

✅ **PASS**: Backend prepares data with camelCase (will convert to snake_case in SQL)

## Test 5: Database Storage (SQL Query)

### Step 1: Get the question ID from backend log
```
=== INSERT COMPLETED ===
New question ID: 1234
========================
```

### Step 2: Run SQL query
```sql
SELECT 
  id,
  standard_focus,
  content_focus,
  feedback_correct,
  feedback_incorrect
FROM questions 
WHERE id = 1234;
```

### Step 3: Verify output
```
id   | standard_focus | content_focus | feedback_correct | feedback_incorrect
-----|----------------|---------------|------------------|-------------------
1234 | your text      | your text     | your text        | your text
```

✅ **PASS**: Database uses snake_case column names

## Test 6: API Response (Network Tab)

### Step 1: Click "Edit" on the question you created

### Step 2: Check Network tab for GET request

### Step 3: Find the response in "Response" tab

You should see JSON like:
```json
{
  "standardFocus": "your text",
  "contentFocus": "your text",
  "feedbackCorrect": "your text",
  "feedbackIncorrect": "your text",
  ...other fields
}
```

✅ **PASS**: API response converts snake_case to camelCase

## Test 7: Frontend Loads (Browser Console)

### Step 1: Check console when editing question

You should see:
```
Editing question - Optional fields: {
  standardFocus: "your text",
  contentFocus: "your text",
  feedbackCorrect: "your text",
  feedbackIncorrect: "your text"
}
```

✅ **PASS**: Frontend receives and uses camelCase

## Test 8: Live Preview Panel

### Step 1: When editing, check the green panel

You should see:
```
✓ Optional Fields Status (Live Preview)
  Standard Focus: your text
  Content Focus: your text
  Feedback Correct: your text
  Feedback Incorrect: your text
```

✅ **PASS**: Live preview displays the correct values

## Complete Test Checklist

- [ ] Test 1: Frontend state uses camelCase
- [ ] Test 2: API request sends camelCase
- [ ] Test 3: Backend receives camelCase
- [ ] Test 4: Backend prepares data correctly
- [ ] Test 5: Database stores in snake_case columns
- [ ] Test 6: API response returns camelCase
- [ ] Test 7: Frontend loads camelCase
- [ ] Test 8: Live preview shows values

## If Any Test Fails

### Frontend Issues (Tests 1, 7, 8)
- Check `QuestionForm.tsx` uses `formData.standardFocus` (not `formData.standard_focus`)
- Verify state initialization includes these fields
- Check input bindings use correct field names

### API Issues (Tests 2, 6)
- Check Network tab shows camelCase in payload
- Verify API service uses correct field names
- Check response parsing

### Backend Issues (Tests 3, 4)
- Check `adminController.js` destructures correct names from `req.body`
- Verify INSERT query uses snake_case column names
- Check response object converts to camelCase

### Database Issues (Test 5)
- Verify columns exist with correct names
- Check column types match requirements
- Run SHOW COLUMNS query to verify

## Quick Verification SQL

```sql
-- Verify column names
SHOW COLUMNS FROM questions WHERE Field LIKE '%focus%' OR Field LIKE '%feedback%';

-- Expected output:
-- standard_focus    | varchar(255)
-- content_focus     | text
-- feedback_correct  | text
-- feedback_incorrect| text

-- Test complete flow
INSERT INTO questions (
  subject_id, grade_id, question_text, question_type, options,
  correct_option_index, difficulty_level,
  standard_focus, content_focus, feedback_correct, feedback_incorrect,
  created_by, expected_time_sec, status
) VALUES (
  1, 1, '<p>Field name test</p>', 'MCQ', '["A","B","C","D"]',
  0, 100,
  'TEST_STANDARD_FOCUS', 'TEST_CONTENT_FOCUS', 
  'TEST_FEEDBACK_CORRECT', 'TEST_FEEDBACK_INCORRECT',
  1, 30, 'Draft'
);

-- Verify
SELECT id, standard_focus, content_focus, feedback_correct, feedback_incorrect
FROM questions 
WHERE standard_focus = 'TEST_STANDARD_FOCUS';

-- Cleanup
DELETE FROM questions WHERE standard_focus = 'TEST_STANDARD_FOCUS';
```

## Summary

All field names are correctly configured:
- ✅ Frontend: camelCase (standardFocus, contentFocus, feedbackCorrect, feedbackIncorrect)
- ✅ API: camelCase (same as frontend)
- ✅ Backend JS: camelCase (same as frontend)
- ✅ Database: snake_case (standard_focus, content_focus, feedback_correct, feedback_incorrect)
- ✅ Conversion: Automatic in backend between camelCase and snake_case

The system is properly configured. If data is not saving, the issue is not with field names.
