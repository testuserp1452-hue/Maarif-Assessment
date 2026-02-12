# Complete Diagnostic & Remediation Guide
## Optional Fields Not Saving/Loading Issue

This guide will help you identify EXACTLY where the data is being lost and how to fix it.

---

## 🔍 DIAGNOSTIC CHECKLIST

Follow these steps IN ORDER. Check each box as you complete it.

### Step 1: Verify Database Columns Exist

**Run this SQL query in your database:**

```sql
DESCRIBE questions;
```

**Expected Result:** You should see these columns:
- `standard_focus` varchar(255)
- `content_focus` text
- `feedback_correct` text
- `feedback_incorrect` text

**✅ If columns exist:** Continue to Step 2
**❌ If columns DON'T exist:** Run this SQL to add them:

```sql
ALTER TABLE questions 
ADD COLUMN standard_focus VARCHAR(255) DEFAULT NULL COMMENT 'Sub-parameter/focus area within the standard',
ADD COLUMN content_focus TEXT DEFAULT NULL COMMENT 'Content Focus description',
ADD COLUMN feedback_correct TEXT DEFAULT NULL COMMENT 'Feedback for correct answer',
ADD COLUMN feedback_incorrect TEXT DEFAULT NULL COMMENT 'Feedback for incorrect answer';
```

---

### Step 2: Test Direct Database Insert

**Run this SQL to directly insert test data:**

```sql
UPDATE questions 
SET 
  standard_focus = 'TEST_DIRECT_INSERT',
  content_focus = 'TEST_DIRECT_INSERT',
  feedback_correct = 'TEST_DIRECT_INSERT',
  feedback_incorrect = 'TEST_DIRECT_INSERT'
WHERE id = 3528;

-- Verify it worked
SELECT id, standard_focus, content_focus, feedback_correct, feedback_incorrect 
FROM questions 
WHERE id = 3528;
```

**Expected Result:** All four fields should show 'TEST_DIRECT_INSERT'

**✅ If data appears:** Database columns work! Continue to Step 3
**❌ If data doesn't appear:** Database issue - check permissions

---

### Step 3: Test Backend Can Read Data

**With backend server running, check the terminal when you edit question 3528.**

Look for this in the backend terminal:
```
Fetching questions for subject...
```

**If you DON'T see any logs:** Backend might not be running or not connected to database.

**To verify backend is reading correctly:**

1. Edit question 3528 in the UI
2. Open browser console (F12)
3. Go to Network tab
4. Look for the GET request to `/api/admin/questions/...`
5. Click on it and check the Response

**Expected Response:** Should include:
```json
{
  "questions": [{
    "id": 3528,
    "standardFocus": "TEST_DIRECT_INSERT",
    "contentFocus": "TEST_DIRECT_INSERT",
    "feedbackCorrect": "TEST_DIRECT_INSERT",
    "feedbackIncorrect": "TEST_DIRECT_INSERT"
  }]
}
```

**✅ If data is in the response:** Backend is reading correctly! Continue to Step 4
**❌ If data is NOT in response:** Backend SELECT query issue - see Remediation A

---

### Step 4: Test Frontend Can Display Data

**After confirming Step 3 works:**

1. Refresh browser (Ctrl+F5)
2. Edit question 3528
3. Scroll to optional fields
4. Check if "TEST_DIRECT_INSERT" appears in the input fields

**✅ If data appears in fields:** Frontend display works! Continue to Step 5
**❌ If fields are empty:** Frontend binding issue - see Remediation B

---

### Step 5: Test Frontend Can Send Data

**Create a NEW question with test data:**

1. Click "Add New Question"
2. Fill required fields (Subject, Grade, Question Type, Question Text, Options, Difficulty, Expected Time)
3. In Standard Focus field, type: `FRONTEND_TEST_STANDARD`
4. In Content Focus field, type: `FRONTEND_TEST_CONTENT`
5. In Feedback Correct field, type: `FRONTEND_TEST_CORRECT`
6. In Feedback Incorrect field, type: `FRONTEND_TEST_INCORRECT`
7. Open browser console (F12) → Network tab
8. Click "Save Question"
9. Look for the POST request to `/api/admin/questions`
10. Click on it → Payload tab

**Expected Payload:** Should include:
```json
{
  "standardFocus": "FRONTEND_TEST_STANDARD",
  "contentFocus": "FRONTEND_TEST_CONTENT",
  "feedbackCorrect": "FRONTEND_TEST_CORRECT",
  "feedbackIncorrect": "FRONTEND_TEST_INCORRECT"
}
```

**✅ If data is in payload:** Frontend is sending correctly! Continue to Step 6
**❌ If data is NOT in payload:** Frontend form issue - see Remediation C

---

### Step 6: Test Backend Can Receive Data

**Check backend terminal when you save the question from Step 5.**

Look for these logs:
```
=== CREATE QUESTION - Optional Fields Received ===
standardFocus: FRONTEND_TEST_STANDARD (type: string)
contentFocus: FRONTEND_TEST_CONTENT (type: string)
feedbackCorrect: FRONTEND_TEST_CORRECT (type: string)
feedbackIncorrect: FRONTEND_TEST_INCORRECT (type: string)
```

**✅ If you see these logs:** Backend is receiving data! Continue to Step 7
**❌ If you DON'T see logs:** Backend not receiving - see Remediation D

---

### Step 7: Test Backend Can Save Data

**Continue checking backend terminal, look for:**
```
=== BEFORE INSERT - Values to Database ===
standardFocus: FRONTEND_TEST_STANDARD
contentFocus: FRONTEND_TEST_CONTENT
feedbackCorrect: FRONTEND_TEST_CORRECT
feedbackIncorrect: FRONTEND_TEST_INCORRECT
=== INSERT COMPLETED ===
New question ID: 3529
```

**✅ If you see these logs:** Backend is trying to save! Continue to Step 8
**❌ If you see an error:** Backend save error - see Remediation E

---

### Step 8: Verify Data Was Saved

**Run this SQL query with the new question ID from Step 7:**

```sql
SELECT id, standard_focus, content_focus, feedback_correct, feedback_incorrect 
FROM questions 
WHERE id = 3529;  -- Use the actual ID from the logs
```

**Expected Result:** All fields should have your test data

**✅ If data is saved:** Everything works! Continue to Step 9
**❌ If data is NULL:** Database save issue - see Remediation F

---

### Step 9: Test Complete Round Trip

**Edit the question you just created:**

1. Click Edit on the new question
2. Check if the optional fields show your test data
3. Change the values to something else
4. Click "Update Question"
5. Edit again
6. Verify the changed values appear

**✅ If everything works:** PROBLEM SOLVED! 🎉
**❌ If something fails:** Go back to the failing step

---

## 🔧 REMEDIATION STEPS

### Remediation A: Backend SELECT Query Issue

**Problem:** Backend is not fetching optional fields from database

**Fix:** Check `adminController.js` line ~2125

Ensure the SELECT query includes:
```javascript
q.standard_focus,
q.content_focus,
q.feedback_correct,
q.feedback_incorrect,
```

**Restart backend after fixing.**

---

### Remediation B: Frontend Binding Issue

**Problem:** Data is received but not displayed in form

**Fix:** Check `QuestionForm.tsx` useEffect (line ~110)

Ensure formData is set with:
```javascript
setFormData({
  ...
  standardFocus: editingQuestion.standardFocus || '',
  contentFocus: editingQuestion.contentFocus || '',
  feedbackCorrect: editingQuestion.feedbackCorrect || '',
  feedbackIncorrect: editingQuestion.feedbackIncorrect || '',
  ...
});
```

And input fields use:
```javascript
value={formData.standardFocus || ''}
```

**Refresh browser after fixing.**

---

### Remediation C: Frontend Form Issue

**Problem:** Form is not sending data to backend

**Fix:** Check `QuestionForm.tsx` handleSubmit (line ~485)

Ensure questionData includes:
```javascript
const questionData: any = {
  ...
  standardFocus: formData.standardFocus || null,
  contentFocus: formData.contentFocus || null,
  feedbackCorrect: formData.feedbackCorrect || null,
  feedbackIncorrect: formData.feedbackIncorrect || null,
  ...
};
```

**Refresh browser after fixing.**

---

### Remediation D: Backend Not Receiving

**Problem:** Backend is not receiving the data from frontend

**Possible causes:**
1. Backend server not running
2. Wrong API endpoint
3. CORS issue
4. Authentication issue

**Fix:**
1. Restart backend: `npm run dev` in backend folder
2. Check browser console for network errors
3. Verify API endpoint in Network tab matches backend routes

---

### Remediation E: Backend Save Error

**Problem:** Backend receives data but fails to save

**Check backend terminal for error message.**

Common errors:
- **"Invalid correct option index"** → Fill all required fields
- **"Grade not found"** → Select a valid grade
- **"Subject not found"** → Select a valid subject
- **SQL error** → Check database connection

**Fix based on the specific error message.**

---

### Remediation F: Database Save Issue

**Problem:** Backend executes INSERT but data is NULL in database

**Possible causes:**
1. Column names mismatch
2. Database permissions
3. Transaction rollback

**Fix:**

1. Verify column names match exactly:
```sql
SHOW COLUMNS FROM questions LIKE '%focus%';
SHOW COLUMNS FROM questions LIKE '%feedback%';
```

2. Check database user permissions:
```sql
SHOW GRANTS FOR CURRENT_USER;
```

3. Check for triggers that might be clearing data:
```sql
SHOW TRIGGERS WHERE `Table` = 'questions';
```

---

## 🎯 QUICK FIX: Run All Tests Automatically

**Create a test question with this exact data:**

- Subject: English
- Grade: Grade 1
- Question Type: MCQ
- Question Text: `DIAGNOSTIC_TEST_QUESTION`
- Options: A, B, C, D (select A as correct)
- Difficulty: 100
- Expected Time: 30
- DOK Level: 1
- **Standard Focus:** `DIAG_STANDARD`
- **Content Focus:** `DIAG_CONTENT`
- **Feedback Correct:** `DIAG_CORRECT`
- **Feedback Incorrect:** `DIAG_INCORRECT`

**Then run this SQL:**
```sql
SELECT 
  id,
  question_text,
  standard_focus,
  content_focus,
  feedback_correct,
  feedback_incorrect
FROM questions
WHERE question_text LIKE '%DIAGNOSTIC_TEST%'
ORDER BY id DESC
LIMIT 1;
```

**If all four fields have "DIAG_" values:** ✅ Everything works!
**If any field is NULL:** ❌ Follow the diagnostic steps above

---

## 📊 EXPECTED BEHAVIOR

### When Creating a Question:

1. **You type:** `test data` in Standard Focus field
2. **Frontend sends:** `{ standardFocus: "test data" }` to backend
3. **Backend receives:** `standardFocus: "test data"`
4. **Backend saves:** `standard_focus = "test data"` to database
5. **Database stores:** `standard_focus` column = `"test data"`

### When Editing a Question:

1. **Backend fetches:** `standard_focus = "test data"` from database
2. **Backend sends:** `{ standardFocus: "test data" }` to frontend
3. **Frontend receives:** `editingQuestion.standardFocus = "test data"`
4. **Frontend displays:** Input field shows `"test data"`

---

## 🚨 COMMON MISTAKES

1. **Not restarting backend** after code changes
2. **Not refreshing browser** (Ctrl+F5) after code changes
3. **Looking at wrong question** - make sure you're editing the one you just created
4. **Database cache** - some database tools cache results, refresh the query
5. **Wrong database** - verify you're connected to the correct database

---

## ✅ SUCCESS CRITERIA

You'll know it's working when:

1. ✅ You can type in the optional fields
2. ✅ You click Save and see no errors
3. ✅ You edit the question again and see your data
4. ✅ The database query shows your data
5. ✅ The diagnostic button shows green "HAS DATA" boxes

---

## 📞 STILL NOT WORKING?

If you've followed all steps and it's still not working, provide:

1. **Backend terminal output** when saving a question
2. **Browser console errors** (F12 → Console tab)
3. **Network tab** - Request payload and Response for the save request
4. **SQL query result** for the question you just created
5. **Which step failed** in the diagnostic checklist

This information will help identify the exact issue.
