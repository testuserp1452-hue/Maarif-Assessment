# Optional Fields Data Flow

## Complete Data Flow Diagram

```
┌─────────────────────────────────────────────────────────────────┐
│ 1. USER TYPES IN FIELD                                          │
│    Input: "evidence"                                             │
└────────────────────────┬────────────────────────────────────────┘
                         │
                         ▼
┌─────────────────────────────────────────────────────────────────┐
│ 2. REACT onChange HANDLER                                        │
│    Console: ✏️ Standard Focus changed: evidence                 │
│    Action: setFormData({ ...formData, standardFocus: "evidence" })│
└────────────────────────┬────────────────────────────────────────┘
                         │
                         ▼
┌─────────────────────────────────────────────────────────────────┐
│ 3. REACT STATE UPDATED                                           │
│    formData.standardFocus = "evidence"                           │
│    Live Preview Panel: Shows "Standard Focus: evidence"          │
└────────────────────────┬────────────────────────────────────────┘
                         │
                         ▼
┌─────────────────────────────────────────────────────────────────┐
│ 4. USER CLICKS "SAVE QUESTION"                                   │
│    Triggers: handleSubmit()                                      │
└────────────────────────┬────────────────────────────────────────┘
                         │
                         ▼
┌─────────────────────────────────────────────────────────────────┐
│ 5. FRONTEND PREPARES DATA                                        │
│    Console: === SAVING QUESTION - Optional Fields ===           │
│    questionData = {                                              │
│      standardFocus: "evidence",                                  │
│      contentFocus: "...",                                        │
│      feedbackCorrect: "...",                                     │
│      feedbackIncorrect: "...",                                   │
│      ...other fields                                             │
│    }                                                             │
└────────────────────────┬────────────────────────────────────────┘
                         │
                         ▼
┌─────────────────────────────────────────────────────────────────┐
│ 6. HTTP POST REQUEST                                             │
│    URL: /api/admin/questions                                     │
│    Method: POST                                                  │
│    Body: JSON with all question data including optional fields   │
│    Check: Network tab → Payload tab                              │
└────────────────────────┬────────────────────────────────────────┘
                         │
                         ▼
┌─────────────────────────────────────────────────────────────────┐
│ 7. BACKEND RECEIVES REQUEST                                      │
│    File: adminController.js → createQuestion()                   │
│    Console: === CREATE QUESTION - Optional Fields Received ===  │
│    Extracts: const { standardFocus, contentFocus, ... } = req.body│
└────────────────────────┬────────────────────────────────────────┘
                         │
                         ▼
┌─────────────────────────────────────────────────────────────────┐
│ 8. BACKEND PREPARES SQL INSERT                                   │
│    Console: === BEFORE INSERT - Values to Database ===          │
│    SQL: INSERT INTO questions (..., standard_focus, ...)         │
│    VALUES (..., ?, ...)                                          │
│    Params: [..., "evidence", ...]                                │
└────────────────────────┬────────────────────────────────────────┘
                         │
                         ▼
┌─────────────────────────────────────────────────────────────────┐
│ 9. DATABASE SAVES DATA                                           │
│    Table: questions                                              │
│    Column: standard_focus = "evidence"                           │
│    Console: === INSERT COMPLETED ===                             │
│    Returns: New question ID                                      │
└────────────────────────┬────────────────────────────────────────┘
                         │
                         ▼
┌─────────────────────────────────────────────────────────────────┐
│ 10. SUCCESS RESPONSE                                             │
│     Status: 201 Created                                          │
│     Body: { message: "Question created", question: {...} }       │
│     Frontend: Shows success message                              │
└─────────────────────────────────────────────────────────────────┘
```

## Verification Points

### Point 1-3: Frontend State
**Check:** Open browser console and type in a field
**Expected:** See ✏️ logs and green live preview panel updates

### Point 4-5: Form Submission
**Check:** Console logs before API call
**Expected:** See "=== SAVING QUESTION ===" with your data

### Point 6: Network Request
**Check:** Network tab → POST request → Payload tab
**Expected:** See standardFocus, contentFocus, etc. in JSON

### Point 7-8: Backend Processing
**Check:** Backend terminal logs
**Expected:** See "=== CREATE QUESTION ===" and "=== BEFORE INSERT ==="

### Point 9: Database
**Check:** Run SQL query
```sql
SELECT id, standard_focus, content_focus, feedback_correct, feedback_incorrect
FROM questions 
ORDER BY id DESC 
LIMIT 1;
```
**Expected:** See your data in the columns

### Point 10: Edit Question
**Check:** Click "Edit" on the question
**Expected:** Optional fields are populated with your data

## Common Failure Points

### Failure at Point 2-3
**Symptom:** No console logs when typing
**Cause:** onChange handler not firing
**Fix:** Check if field is disabled or React state issue

### Failure at Point 5
**Symptom:** Console shows empty values
**Cause:** formData not updated correctly
**Fix:** Check React state management

### Failure at Point 6
**Symptom:** Fields missing from Network payload
**Cause:** Data not included in API call
**Fix:** Check handleSubmit function

### Failure at Point 7
**Symptom:** Backend doesn't log received data
**Cause:** Backend not receiving request
**Fix:** Check backend is running and API endpoint

### Failure at Point 9
**Symptom:** Database columns are NULL
**Cause:** SQL INSERT not including fields
**Fix:** Check database schema and INSERT query

## Debug Commands

### Check React State
```javascript
// In browser console
console.log('Current formData:', formData);
```

### Check Network Request
```
1. Open DevTools (F12)
2. Go to Network tab
3. Click "Save Question"
4. Find POST request to /api/admin/questions
5. Click on it
6. Check "Payload" tab
```

### Check Backend Logs
```
Look for these in backend terminal:
- "=== CREATE QUESTION - Optional Fields Received ==="
- "=== BEFORE INSERT - Values to Database ==="
- "=== INSERT COMPLETED ==="
```

### Check Database
```sql
-- Check if columns exist
SHOW COLUMNS FROM questions LIKE '%focus%';

-- Check latest question
SELECT * FROM questions ORDER BY id DESC LIMIT 1;
```
