# Run Database Test - Add Data to Optional Fields

This will directly update question 3528 in the database with test data for all optional fields.

## Option 1: Run Node.js Script (Recommended)

1. Open terminal in the `backend` folder
2. Run:
   ```bash
   node test-optional-fields.js
   ```

3. You should see:
   ```
   ✅ Connected to database
   📝 Updating question 3528 with test data...
   ✅ Updated 1 row(s)
   🔍 Verifying the update...
   ✅ Question data after update:
   ────────────────────────────────────────────────────────────────────────────────
   ID: 3528
   Question Text: <p>Test</p>...
   
   Standard Focus: evidence and inference
   Content Focus: Students should demonstrate understanding of textual evidence...
   Feedback Correct: Excellent work! You correctly identified the answer...
   Feedback Incorrect: Not quite. Review the passage again...
   Updated At: 2026-02-12 ...
   ────────────────────────────────────────────────────────────────────────────────
   
   ✅ SUCCESS! All optional fields have been populated.
   ```

4. **Refresh your browser** (Ctrl+F5)
5. **Edit question 3528**
6. **The optional fields should now show the test data!**
7. **Click the Diagnostic button** - you should see GREEN boxes with "HAS DATA"

## Option 2: Run SQL Directly

If you have direct database access (MySQL Workbench, phpMyAdmin, etc.):

1. Open your database tool
2. Connect to the `maarif_assessment` database
3. Run this SQL:

```sql
-- Update question 3528 with test data
UPDATE questions 
SET 
  standard_focus = 'evidence and inference',
  content_focus = 'Students should demonstrate understanding of textual evidence and make logical inferences based on the passage.',
  feedback_correct = 'Excellent work! You correctly identified the answer by using evidence from the text.',
  feedback_incorrect = 'Not quite. Review the passage again and look for key details that support the correct answer.',
  updated_at = CURRENT_TIMESTAMP
WHERE id = 3528;

-- Verify the update
SELECT 
  id,
  question_text,
  standard_focus,
  content_focus,
  feedback_correct,
  feedback_incorrect,
  updated_at
FROM questions
WHERE id = 3528;
```

4. Check the SELECT results - all fields should have data
5. **Refresh your browser** (Ctrl+F5)
6. **Edit question 3528**
7. **The optional fields should now show the test data!**

## What This Proves

If the fields show up after running this script, it proves:
- ✅ The database columns exist and work
- ✅ The backend can read the data
- ✅ The frontend can display the data
- ✅ The entire data flow is working

The only issue is that the UPDATE from the form is not saving the data properly.

## Troubleshooting

If fields are STILL empty after running this:

1. Check the backend terminal for the verification output
2. Make sure you refreshed the browser (Ctrl+F5)
3. Make sure you're editing question 3528 (not a different question)
4. Check browser console (F12) for any errors
5. Click the Diagnostic button to see the actual database values

## Next Steps After Success

Once you see the data showing up:

1. Try EDITING the fields (change the text)
2. Click "Update Question"
3. Check backend terminal for the logs I added
4. Edit again to see if your changes were saved

This will help us identify if the issue is with:
- Reading from database (if this test fails)
- Writing to database (if this test works but manual edits don't save)
