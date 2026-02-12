# Field Diagnostic Guide

## Issue: Optional Fields Not Showing When Editing Questions

Fields affected:
- Standard Focus (Optional)
- Content Focus (Optional)
- Feedback for Correct Answer (Optional)
- Feedback for Incorrect Answer (Optional)

## How to Use the Debug Button

1. **Open the Edit Question Form**
   - Go to Admin Dashboard → Questions
   - Click "Edit" on any question

2. **Click the "Debug Fields" Button**
   - You'll see a yellow button next to the X (close) button
   - Click it to see a diagnostic report

3. **Read the Diagnostic Report**
   - An alert will show you the status of each field
   - Check the browser console (F12) for detailed information

## Understanding the Diagnostic Results

### ✅ Field Has Value
```
✅ standardFocus has value
```
**Meaning**: The field has data in the database and should be displayed in the form.

**If you still don't see it**: There's a UI rendering issue. Check that the input field is visible on the page.

### ❌ Field is NULL in Database
```
❌ standardFocus is NULL in database
```
**Meaning**: This question was created without filling in this optional field, or the data wasn't saved.

**Solution**: 
1. Fill in the field now
2. Save the question
3. Edit again - the field should now be populated

## Common Scenarios

### Scenario 1: All Fields Show ❌ (NULL)
**Diagnosis**: The question was created before these fields were added or without filling them in.

**Solution**: This is expected behavior. These are optional fields. To add data:
1. Fill in the fields you want
2. Click "Save Question"
3. Edit the question again - fields will now be populated

### Scenario 2: Some Fields Show ✅ But Don't Appear in Form
**Diagnosis**: Data exists but isn't being displayed (UI issue).

**Solution**: 
1. Check browser console for errors
2. Verify the input fields are visible (scroll down if needed)
3. Try refreshing the page

### Scenario 3: Fields Show ✅ and Appear Correctly
**Diagnosis**: Everything is working correctly!

**No action needed**: The fields are functioning as expected.

## Technical Details

### Data Flow
1. **Database** → Question data stored with optional fields
2. **Backend API** → `getQuestionsBySubject` returns all fields including:
   - `standard_focus`
   - `content_focus`
   - `feedback_correct`
   - `feedback_incorrect`
3. **Frontend** → `editingQuestion` prop contains the data
4. **Form State** → `formData` is populated from `editingQuestion`
5. **UI** → Input fields bound to `formData`

### Where to Check

1. **Browser Console** (F12 → Console tab)
   - Look for: `Setting form data for editing - ALL FIELDS`
   - Look for: `Editing question - Optional fields`

2. **Network Tab** (F12 → Network tab)
   - Find the API call to get questions
   - Check the response to see if fields are included

3. **Database**
   - Query: `SELECT standard_focus, content_focus, feedback_correct, feedback_incorrect FROM questions WHERE id = ?`
   - Check if values are NULL or have data

## Expected Behavior

### For NEW Questions
1. Create question → Fill in optional fields → Save
2. Edit question → Fields are populated ✅

### For OLD Questions (Created Before These Fields Existed)
1. Edit question → Fields are empty (NULL in database) ❌
2. Fill in fields → Save
3. Edit again → Fields are now populated ✅

## Troubleshooting Steps

1. **Click "Debug Fields" button** - See what data exists
2. **Check browser console** - Look for error messages
3. **Test with a new question** - Create one with all fields filled
4. **Verify backend is running** - Make sure API is responding
5. **Check database** - Verify columns exist and have data

## Need More Help?

If the diagnostic shows:
- ✅ All fields have values
- But you still don't see them in the form

Then there's a UI rendering issue. Check:
1. Are you scrolling down to see all fields?
2. Are there any JavaScript errors in console?
3. Is the form rendering correctly?

The code is correct - the issue is likely that the questions don't have data in these optional fields yet.
