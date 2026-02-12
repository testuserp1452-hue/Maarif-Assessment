# Test Optional Fields - Step by Step Guide

## What Was Fixed
The optional fields (Standard Focus, Content Focus, Feedback Correct, Feedback Incorrect) were previously disabled when `questionType` was not selected. This has been fixed and additional console logging has been added to track the data flow.

## Testing Steps

### Step 1: Refresh Your Browser
Press `Ctrl + F5` (or `Cmd + Shift + R` on Mac) to do a hard refresh and clear the cache.

### Step 2: Open Browser Console
Press `F12` to open Developer Tools, then click on the "Console" tab.

### Step 3: Create a New Question
1. Go to Admin Dashboard → Questions tab
2. Click "Create New Question"
3. Select a Subject and Grade
4. Select a Question Type (e.g., MCQ)
5. Fill in the required fields (Question Text, Options, etc.)

### Step 4: Fill in Optional Fields
Type in each of the optional fields:
- **Standard Focus**: Type something like "evidence"
- **Content Focus**: Type something like "analyzing text evidence"
- **Feedback Correct**: Type something like "Great job!"
- **Feedback Incorrect**: Type something like "Try again"

### Step 5: Watch the Console
As you type, you should see console logs like:
```
✏️ Standard Focus changed: evidence
✏️ Content Focus changed: analyzing text evidence
✏️ Feedback Correct changed: Great job!
✏️ Feedback Incorrect changed: Try again
```

### Step 6: Save the Question
Click "Save Question" button.

### Step 7: Check Console for Save Data
You should see:
```
=== SAVING QUESTION - Optional Fields ===
standardFocus: evidence
contentFocus: analyzing text evidence
feedbackCorrect: Great job!
feedbackIncorrect: Try again
questionData being sent: {...}
=========================================
```

### Step 8: Check Network Tab
1. In Developer Tools, click the "Network" tab
2. Find the POST request to `/api/admin/questions`
3. Click on it and check the "Payload" tab
4. Verify that `standardFocus`, `contentFocus`, `feedbackCorrect`, and `feedbackIncorrect` are present with your values

### Step 9: Check Backend Terminal
In your backend terminal, you should see:
```
=== CREATE QUESTION - Optional Fields Received ===
standardFocus: evidence (type: string)
contentFocus: analyzing text evidence (type: string)
feedbackCorrect: Great job! (type: string)
feedbackIncorrect: Try again (type: string)
==================================================

=== BEFORE INSERT - Values to Database ===
standardFocus: evidence
contentFocus: analyzing text evidence
feedbackCorrect: Great job!
feedbackIncorrect: Try again
==========================================

=== INSERT COMPLETED ===
New question ID: [some number]
========================
```

### Step 10: Verify in Database
Run this SQL query (replace `[question_id]` with the ID from Step 9):
```sql
SELECT id, standard_focus, content_focus, feedback_correct, feedback_incorrect 
FROM questions 
WHERE id = [question_id];
```

You should see your data in the database.

### Step 11: Edit the Question
1. Click "Edit" on the question you just created
2. The optional fields should be populated with the values you entered
3. You should see console logs:
```
Editing question - Optional fields: {
  standardFocus: "evidence",
  contentFocus: "analyzing text evidence",
  feedbackCorrect: "Great job!",
  feedbackIncorrect: "Try again"
}
```

## If It Still Doesn't Work

### Check 1: Are the fields visible and enabled?
- The fields should appear after you select a Question Type
- They should NOT be grayed out or disabled
- You should be able to click and type in them

### Check 2: Is the data being captured?
- Check the console logs when you type
- If you don't see the "✏️" logs, the onChange handler is not firing

### Check 3: Is the data being sent?
- Check the Network tab payload
- If the fields are missing from the payload, the issue is in the frontend

### Check 4: Is the backend receiving the data?
- Check the backend terminal logs
- If you don't see the "CREATE QUESTION - Optional Fields Received" log, the backend is not receiving the data

### Check 5: Is the data being saved to database?
- Run the SQL query to check the database
- If the fields are NULL, the INSERT query is not working

## Common Issues

### Issue: Fields are grayed out
**Solution**: Make sure you selected a Question Type first. The fields are only enabled when `questionType` is set.

### Issue: Data is not being sent to backend
**Solution**: Check that you're using the latest code. The fields should be in the `questionData` object in the `handleSubmit` function.

### Issue: Backend is not receiving the data
**Solution**: Check that the backend is running and the API endpoint is correct.

### Issue: Data is not being saved to database
**Solution**: Check that the database columns exist:
```sql
SHOW COLUMNS FROM questions LIKE '%focus%';
SHOW COLUMNS FROM questions LIKE '%feedback%';
```

You should see:
- `standard_focus` (TEXT)
- `content_focus` (TEXT)
- `feedback_correct` (TEXT)
- `feedback_incorrect` (TEXT)
