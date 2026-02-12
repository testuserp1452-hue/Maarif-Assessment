# Field Names Visual Reference

## Complete Field Name Flow

```
┌─────────────────────────────────────────────────────────────────────┐
│                         USER INTERFACE                               │
│                                                                      │
│  Input Field Labels:                                                │
│  • "Standard Focus (Optional)"                                      │
│  • "Content Focus (Optional)"                                       │
│  • "Feedback for Correct Answer (Optional)"                         │
│  • "Feedback for Incorrect Answer (Optional)"                       │
└──────────────────────────────┬──────────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────────┐
│                    FRONTEND STATE (React)                            │
│                    File: QuestionForm.tsx                            │
│                                                                      │
│  const [formData, setFormData] = useState({                         │
│    standardFocus: '',        ← camelCase                            │
│    contentFocus: '',         ← camelCase                            │
│    feedbackCorrect: '',      ← camelCase                            │
│    feedbackIncorrect: '',    ← camelCase                            │
│  });                                                                 │
└──────────────────────────────┬──────────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────────┐
│                    API REQUEST (JSON)                                │
│                    POST /api/admin/questions                         │
│                                                                      │
│  {                                                                   │
│    "standardFocus": "evidence",        ← camelCase                  │
│    "contentFocus": "analyzing text",   ← camelCase                  │
│    "feedbackCorrect": "Great job!",    ← camelCase                  │
│    "feedbackIncorrect": "Try again"    ← camelCase                  │
│  }                                                                   │
└──────────────────────────────┬──────────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────────┐
│                    BACKEND (JavaScript)                              │
│                    File: adminController.js                          │
│                                                                      │
│  const {                                                             │
│    standardFocus,      ← camelCase (from req.body)                  │
│    contentFocus,       ← camelCase (from req.body)                  │
│    feedbackCorrect,    ← camelCase (from req.body)                  │
│    feedbackIncorrect   ← camelCase (from req.body)                  │
│  } = req.body;                                                       │
└──────────────────────────────┬──────────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────────┐
│                    SQL INSERT QUERY                                  │
│                                                                      │
│  INSERT INTO questions (                                             │
│    ...,                                                              │
│    standard_focus,      ← snake_case (database column)              │
│    content_focus,       ← snake_case (database column)              │
│    feedback_correct,    ← snake_case (database column)              │
│    feedback_incorrect,  ← snake_case (database column)              │
│    ...                                                               │
│  ) VALUES (?, ?, ?, ?, ...)                                          │
│                                                                      │
│  Parameters:                                                         │
│  [                                                                   │
│    ...,                                                              │
│    standardFocus || null,      ← camelCase variable                 │
│    contentFocus || null,       ← camelCase variable                 │
│    feedbackCorrect || null,    ← camelCase variable                 │
│    feedbackIncorrect || null,  ← camelCase variable                 │
│    ...                                                               │
│  ]                                                                   │
└──────────────────────────────┬──────────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────────┐
│                    DATABASE TABLE                                    │
│                    Table: questions                                  │
│                                                                      │
│  Columns:                                                            │
│  • standard_focus VARCHAR(255)      ← snake_case                    │
│  • content_focus TEXT               ← snake_case                    │
│  • feedback_correct TEXT            ← snake_case                    │
│  • feedback_incorrect TEXT          ← snake_case                    │
│                                                                      │
│  Data stored:                                                        │
│  | standard_focus | content_focus      | feedback_correct | ...     │
│  |----------------|---------------------|------------------|         │
│  | evidence       | analyzing text      | Great job!       | ...     │
└──────────────────────────────┬──────────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────────┐
│                    SQL SELECT QUERY                                  │
│                                                                      │
│  SELECT                                                              │
│    ...,                                                              │
│    standard_focus,      ← snake_case (database column)              │
│    content_focus,       ← snake_case (database column)              │
│    feedback_correct,    ← snake_case (database column)              │
│    feedback_incorrect,  ← snake_case (database column)              │
│    ...                                                               │
│  FROM questions                                                      │
│  WHERE id = ?                                                        │
└──────────────────────────────┬──────────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────────┐
│                    BACKEND RESPONSE                                  │
│                    File: adminController.js                          │
│                                                                      │
│  Response object:                                                    │
│  {                                                                   │
│    standardFocus: question.standard_focus,      ← Convert to camel  │
│    contentFocus: question.content_focus,        ← Convert to camel  │
│    feedbackCorrect: question.feedback_correct,  ← Convert to camel  │
│    feedbackIncorrect: question.feedback_incorrect ← Convert to camel│
│  }                                                                   │
└──────────────────────────────┬──────────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────────┐
│                    API RESPONSE (JSON)                               │
│                                                                      │
│  {                                                                   │
│    "standardFocus": "evidence",        ← camelCase                  │
│    "contentFocus": "analyzing text",   ← camelCase                  │
│    "feedbackCorrect": "Great job!",    ← camelCase                  │
│    "feedbackIncorrect": "Try again"    ← camelCase                  │
│  }                                                                   │
└──────────────────────────────┬──────────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────────┐
│                    FRONTEND LOADS DATA                               │
│                    File: QuestionForm.tsx                            │
│                                                                      │
│  setFormData({                                                       │
│    standardFocus: editingQuestion.standardFocus || '',              │
│    contentFocus: editingQuestion.contentFocus || '',                │
│    feedbackCorrect: editingQuestion.feedbackCorrect || '',          │
│    feedbackIncorrect: editingQuestion.feedbackIncorrect || ''       │
│  });                                                                 │
└──────────────────────────────┬──────────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────────┐
│                    USER SEES DATA                                    │
│                                                                      │
│  Input fields populated with values:                                │
│  • Standard Focus: "evidence"                                       │
│  • Content Focus: "analyzing text"                                  │
│  • Feedback Correct: "Great job!"                                   │
│  • Feedback Incorrect: "Try again"                                  │
└─────────────────────────────────────────────────────────────────────┘
```

## Key Points

### 1. Naming Convention
- **Frontend/API/Backend JavaScript**: camelCase
  - `standardFocus`, `contentFocus`, `feedbackCorrect`, `feedbackIncorrect`
- **Database**: snake_case
  - `standard_focus`, `content_focus`, `feedback_correct`, `feedback_incorrect`

### 2. Conversion Points
- **Backend → Database**: camelCase variables used in snake_case SQL columns
- **Database → Backend**: snake_case columns converted to camelCase in response

### 3. No Manual Conversion Needed
The conversion between camelCase and snake_case happens automatically:
- SQL query uses snake_case column names
- JavaScript variables use camelCase
- MySQL automatically maps the values

## Side-by-Side Comparison

| Layer | Standard Focus | Content Focus | Feedback Correct | Feedback Incorrect |
|-------|----------------|---------------|------------------|-------------------|
| **UI Label** | "Standard Focus (Optional)" | "Content Focus (Optional)" | "Feedback for Correct Answer (Optional)" | "Feedback for Incorrect Answer (Optional)" |
| **React State** | `standardFocus` | `contentFocus` | `feedbackCorrect` | `feedbackIncorrect` |
| **API JSON** | `"standardFocus"` | `"contentFocus"` | `"feedbackCorrect"` | `"feedbackIncorrect"` |
| **Backend JS** | `standardFocus` | `contentFocus` | `feedbackCorrect` | `feedbackIncorrect` |
| **SQL Column** | `standard_focus` | `content_focus` | `feedback_correct` | `feedback_incorrect` |

## Example Values Flow

Let's trace "evidence" through the system:

```
User types: "evidence"
    ↓
formData.standardFocus = "evidence"
    ↓
API sends: { "standardFocus": "evidence" }
    ↓
Backend receives: standardFocus = "evidence"
    ↓
SQL INSERT: standard_focus = "evidence"
    ↓
Database stores: standard_focus | evidence
    ↓
SQL SELECT: standard_focus = "evidence"
    ↓
Backend converts: standardFocus = question.standard_focus
    ↓
API returns: { "standardFocus": "evidence" }
    ↓
Frontend loads: formData.standardFocus = "evidence"
    ↓
User sees: "evidence" in input field
```

## Verification Commands

### Check Frontend (Browser Console)
```javascript
console.log(formData.standardFocus);
console.log(formData.contentFocus);
console.log(formData.feedbackCorrect);
console.log(formData.feedbackIncorrect);
```

### Check API (Network Tab)
Look for these keys in JSON:
- `standardFocus`
- `contentFocus`
- `feedbackCorrect`
- `feedbackIncorrect`

### Check Database (SQL)
```sql
SELECT 
  standard_focus,
  content_focus,
  feedback_correct,
  feedback_incorrect
FROM questions
WHERE id = ?;
```

## Common Mistakes

### ❌ Wrong: Using snake_case in frontend
```javascript
// DON'T DO THIS
formData.standard_focus = "evidence";  // ❌
```

### ✅ Correct: Using camelCase in frontend
```javascript
// DO THIS
formData.standardFocus = "evidence";  // ✅
```

### ❌ Wrong: Using camelCase in SQL
```sql
-- DON'T DO THIS
SELECT standardFocus FROM questions;  -- ❌
```

### ✅ Correct: Using snake_case in SQL
```sql
-- DO THIS
SELECT standard_focus FROM questions;  -- ✅
```

## Summary

The field naming is consistent and correct throughout the system:
- ✅ Frontend uses camelCase
- ✅ API uses camelCase
- ✅ Backend JavaScript uses camelCase
- ✅ Database uses snake_case
- ✅ Conversion is automatic and transparent

If data is not saving, the issue is NOT with field names.
