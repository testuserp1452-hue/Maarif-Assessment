# Field Names Mapping - Complete Reference

## The 4 Optional Fields

### 1. Standard Focus
- **Frontend (React state)**: `standardFocus` (camelCase)
- **API Request/Response**: `standardFocus` (camelCase)
- **Backend (JavaScript)**: `standardFocus` (camelCase)
- **Database Column**: `standard_focus` (snake_case)
- **Type**: VARCHAR(255)
- **Description**: Sub-parameter/focus area within the standard (e.g., "evidence", "inference", "modeling")

### 2. Content Focus
- **Frontend (React state)**: `contentFocus` (camelCase)
- **API Request/Response**: `contentFocus` (camelCase)
- **Backend (JavaScript)**: `contentFocus` (camelCase)
- **Database Column**: `content_focus` (snake_case)
- **Type**: TEXT
- **Description**: Content Focus description - parameters for DOK level used in AI grading

### 3. Feedback Correct
- **Frontend (React state)**: `feedbackCorrect` (camelCase)
- **API Request/Response**: `feedbackCorrect` (camelCase)
- **Backend (JavaScript)**: `feedbackCorrect` (camelCase)
- **Database Column**: `feedback_correct` (snake_case)
- **Type**: TEXT
- **Description**: Feedback message shown when student answers correctly

### 4. Feedback Incorrect
- **Frontend (React state)**: `feedbackIncorrect` (camelCase)
- **API Request/Response**: `feedbackIncorrect` (camelCase)
- **Backend (JavaScript)**: `feedbackIncorrect` (camelCase)
- **Database Column**: `feedback_incorrect` (snake_case)
- **Type**: TEXT
- **Description**: Feedback message shown when student answers incorrectly

## Complete Data Flow with Exact Names

### Frontend → API Request
```javascript
// In QuestionForm.tsx - formData state
const formData = {
  standardFocus: 'evidence',        // ← User types here
  contentFocus: 'analyzing text',   // ← User types here
  feedbackCorrect: 'Great job!',    // ← User types here
  feedbackIncorrect: 'Try again'    // ← User types here
};

// In handleSubmit - API call
const questionData = {
  standardFocus: formData.standardFocus,      // → Sent to API
  contentFocus: formData.contentFocus,        // → Sent to API
  feedbackCorrect: formData.feedbackCorrect,  // → Sent to API
  feedbackIncorrect: formData.feedbackIncorrect // → Sent to API
};
```

### API Request → Backend
```javascript
// In adminController.js - createQuestion function
const { 
  standardFocus,      // ← Received from API
  contentFocus,       // ← Received from API
  feedbackCorrect,    // ← Received from API
  feedbackIncorrect   // ← Received from API
} = req.body;
```

### Backend → Database
```javascript
// SQL INSERT query
INSERT INTO questions (
  ...,
  standard_focus,      // ← Database column (snake_case)
  content_focus,       // ← Database column (snake_case)
  feedback_correct,    // ← Database column (snake_case)
  feedback_incorrect,  // ← Database column (snake_case)
  ...
) VALUES (?, ?, ?, ?, ...)

// Parameters array
[
  ...,
  standardFocus || null,      // → Saved to standard_focus
  contentFocus || null,       // → Saved to content_focus
  feedbackCorrect || null,    // → Saved to feedback_correct
  feedbackIncorrect || null,  // → Saved to feedback_incorrect
  ...
]
```

### Database → Backend
```javascript
// SQL SELECT query
SELECT 
  ...,
  standard_focus,      // ← Database column
  content_focus,       // ← Database column
  feedback_correct,    // ← Database column
  feedback_incorrect,  // ← Database column
  ...
FROM questions
```

### Backend → API Response
```javascript
// Response object
{
  standardFocus: question.standard_focus,      // → Converted to camelCase
  contentFocus: question.content_focus,        // → Converted to camelCase
  feedbackCorrect: question.feedback_correct,  // → Converted to camelCase
  feedbackIncorrect: question.feedback_incorrect // → Converted to camelCase
}
```

### API Response → Frontend
```javascript
// In QuestionForm.tsx - useEffect when editing
setFormData({
  standardFocus: editingQuestion.standardFocus || '',      // ← Populated from API
  contentFocus: editingQuestion.contentFocus || '',        // ← Populated from API
  feedbackCorrect: editingQuestion.feedbackCorrect || '',  // ← Populated from API
  feedbackIncorrect: editingQuestion.feedbackIncorrect || '' // ← Populated from API
});
```

## Verification Checklist

### ✅ Frontend (QuestionForm.tsx)
- [ ] State uses `standardFocus` (camelCase)
- [ ] State uses `contentFocus` (camelCase)
- [ ] State uses `feedbackCorrect` (camelCase)
- [ ] State uses `feedbackIncorrect` (camelCase)
- [ ] Input fields bind to these state properties
- [ ] handleSubmit sends these fields in questionData

### ✅ Backend (adminController.js)
- [ ] createQuestion destructures `standardFocus` from req.body
- [ ] createQuestion destructures `contentFocus` from req.body
- [ ] createQuestion destructures `feedbackCorrect` from req.body
- [ ] createQuestion destructures `feedbackIncorrect` from req.body
- [ ] INSERT query includes `standard_focus` column
- [ ] INSERT query includes `content_focus` column
- [ ] INSERT query includes `feedback_correct` column
- [ ] INSERT query includes `feedback_incorrect` column
- [ ] SELECT query includes these columns
- [ ] Response converts snake_case to camelCase

### ✅ Database (questions table)
- [ ] Column `standard_focus` exists (VARCHAR(255))
- [ ] Column `content_focus` exists (TEXT)
- [ ] Column `feedback_correct` exists (TEXT)
- [ ] Column `feedback_incorrect` exists (TEXT)

## SQL Verification Queries

```sql
-- Check columns exist
SHOW COLUMNS FROM questions WHERE Field IN (
  'standard_focus', 
  'content_focus', 
  'feedback_correct', 
  'feedback_incorrect'
);

-- Expected output:
-- standard_focus    | varchar(255) | YES
-- content_focus     | text         | YES
-- feedback_correct  | text         | YES
-- feedback_incorrect| text         | YES

-- Test insert with exact field names
INSERT INTO questions (
  subject_id, grade_id, question_text, question_type, 
  options, correct_option_index, difficulty_level,
  standard_focus, content_focus, 
  feedback_correct, feedback_incorrect,
  created_by, expected_time_sec, status
) VALUES (
  1, 1, '<p>Test question</p>', 'MCQ',
  '["A","B","C","D"]', 0, 100,
  'test standard focus',
  'test content focus',
  'test feedback correct',
  'test feedback incorrect',
  1, 30, 'Draft'
);

-- Verify the insert
SELECT 
  id, 
  standard_focus, 
  content_focus, 
  feedback_correct, 
  feedback_incorrect
FROM questions 
WHERE id = LAST_INSERT_ID();
```

## Common Mistakes to Avoid

### ❌ Wrong: Using snake_case in frontend
```javascript
// DON'T DO THIS
const formData = {
  standard_focus: '',  // ❌ Wrong
  content_focus: ''    // ❌ Wrong
};
```

### ✅ Correct: Using camelCase in frontend
```javascript
// DO THIS
const formData = {
  standardFocus: '',   // ✅ Correct
  contentFocus: ''     // ✅ Correct
};
```

### ❌ Wrong: Using camelCase in SQL
```sql
-- DON'T DO THIS
INSERT INTO questions (standardFocus, contentFocus) -- ❌ Wrong
```

### ✅ Correct: Using snake_case in SQL
```sql
-- DO THIS
INSERT INTO questions (standard_focus, content_focus) -- ✅ Correct
```

## Current Status

All field names are correctly configured:
- ✅ Frontend uses camelCase
- ✅ Backend uses camelCase for JavaScript
- ✅ Backend uses snake_case for SQL
- ✅ Database columns use snake_case
- ✅ Conversion happens automatically in backend
