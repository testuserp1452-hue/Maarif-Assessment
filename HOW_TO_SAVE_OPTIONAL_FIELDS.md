# How to Save Optional Fields - Step by Step

## Quick Answer
The optional fields ARE working! They're just empty because old questions were created without them. Follow these steps to save data in these fields.

---

## Step-by-Step Instructions

### 1. Open Edit Mode

1. Go to **Admin Dashboard**
2. Click **Questions** tab
3. Find any question (e.g., question ID 3528)
4. Click the **Edit** button (pencil icon)

### 2. Scroll Down to Optional Fields

Scroll down past these sections:
- Subject
- Grade  
- Question Type
- Question Text
- Answer Options
- Difficulty Level
- Expected Time
- DOK Level

You will find these **4 optional fields**:

```
┌─────────────────────────────────────────────────────┐
│ Standard Focus (Optional)                           │
│ ┌─────────────────────────────────────────────────┐ │
│ │ [Empty text input]                              │ │
│ └─────────────────────────────────────────────────┘ │
│ Sub-parameter/focus area within the standard...     │
└─────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────┐
│ Content Focus (Optional)                            │
│ ┌─────────────────────────────────────────────────┐ │
│ │ [Empty textarea]                                │ │
│ │                                                 │ │
│ └─────────────────────────────────────────────────┘ │
│ Enter the content focus description...              │
└─────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────┐
│ Feedback for Correct Answer (Optional)              │
│ ┌─────────────────────────────────────────────────┐ │
│ │ [Empty textarea]                                │ │
│ └─────────────────────────────────────────────────┘ │
│ Optional feedback message displayed when...         │
└─────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────┐
│ Feedback for Incorrect Answer (Optional)            │
│ ┌─────────────────────────────────────────────────┐ │
│ │ [Empty textarea]                                │ │
│ └─────────────────────────────────────────────────┘ │
│ Optional feedback message displayed when...         │
└─────────────────────────────────────────────────────┘
```

### 3. Fill in the Fields

Type your data into each field. Example:

**Standard Focus:**
```
evidence and inference
```

**Content Focus:**
```
Students should demonstrate understanding of textual evidence and make logical inferences based on the passage.
```

**Feedback for Correct Answer:**
```
Excellent work! You correctly identified the answer by using evidence from the text.
```

**Feedback for Incorrect Answer:**
```
Not quite. Review the passage again and look for key details that support the correct answer. Pay attention to specific words and phrases.
```

### 4. Save the Question

1. Scroll to the bottom
2. Click the **"Update Question"** button (blue button)
3. Wait for success message

### 5. Verify the Save

**Method 1: Edit Again**
1. Click "Edit" on the same question
2. Scroll down to the optional fields
3. ✅ Your data should now be there!

**Method 2: Use Diagnostic Tool**
1. Click "Edit" on the question
2. Click the **yellow "Diagnostic" button** in the top-right corner
3. Look at the Field Status section
4. ✅ All fields should show **green boxes** with "HAS DATA"

### 6. Check Browser Console (Optional)

1. Press **F12** to open browser console
2. Look for this log when you save:

```
=== SAVING QUESTION - Optional Fields ===
standardFocus: evidence and inference
contentFocus: Students should demonstrate understanding...
feedbackCorrect: Excellent work! You correctly identified...
feedbackIncorrect: Not quite. Review the passage again...
questionData being sent: {...}
=========================================
```

This confirms the data is being sent to the backend.

---

## Why Were Fields Empty Before?

The fields were empty because:

1. **Old questions** were created before these fields existed
2. **Optional fields** were not filled in when the question was created
3. **Database stores NULL** for fields that were never filled

This is **normal and expected behavior** for optional fields!

---

## What Happens When You Save?

```
┌──────────────┐
│ You type in  │
│ the fields   │
└──────┬───────┘
       │
       ▼
┌──────────────────────┐
│ Click "Update        │
│ Question" button     │
└──────┬───────────────┘
       │
       ▼
┌──────────────────────────────┐
│ Frontend sends data to       │
│ backend API                  │
│ (with your optional fields)  │
└──────┬───────────────────────┘
       │
       ▼
┌──────────────────────────────┐
│ Backend saves to database:   │
│ UPDATE questions SET         │
│   standard_focus = '...',    │
│   content_focus = '...',     │
│   feedback_correct = '...',  │
│   feedback_incorrect = '...' │
│ WHERE id = 3528              │
└──────┬───────────────────────┘
       │
       ▼
┌──────────────────────────────┐
│ ✅ Data is now in database!  │
│ Edit again to see it         │
└──────────────────────────────┘
```

---

## Common Questions

### Q: Why don't I see my data after saving?
**A:** Make sure you:
1. Actually typed something in the fields
2. Clicked "Update Question" button
3. Waited for the success message
4. Refreshed or re-opened the edit form

### Q: How do I know if it's really saved?
**A:** Three ways:
1. Edit the question again - fields should be populated
2. Click the Diagnostic button - should show green "HAS DATA"
3. Check browser console (F12) - should see the debug log

### Q: Will this work for new questions too?
**A:** Yes! When creating a new question, you can fill in these optional fields and they will be saved immediately.

### Q: What if I leave them empty?
**A:** That's fine! They're optional. The question will save with NULL values in these fields.

---

## Summary

✅ **The code is working correctly**
✅ **The database has the columns**
✅ **The fields are properly connected**
✅ **Data will be saved when you fill them in**

The fields appear empty for old questions because they were created without this data. This is expected behavior for optional fields.

**To save data:** Just fill in the fields and click "Update Question"!
