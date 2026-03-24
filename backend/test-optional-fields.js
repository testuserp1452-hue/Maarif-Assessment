// Test script to directly update optional fields in the database
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Load environment variables
dotenv.config({ path: join(__dirname, '.env') });

async function testOptionalFields() {
  let connection;
  
  try {
    // Create database connection
    connection = await mysql.createConnection({
      host: process.env.DB_HOST || 'localhost',
      user: process.env.DB_USER || 'root',
      password: process.env.DB_PASSWORD || '',
      database: process.env.DB_NAME || 'Metronome_assessment'
    });

    console.log('✅ Connected to database');

    // Update question 3528 with test data
    const questionId = 3528;
    
    console.log(`\n📝 Updating question ${questionId} with test data...`);
    
    const [updateResult] = await connection.execute(
      `UPDATE questions 
       SET 
         standard_focus = ?,
         content_focus = ?,
         feedback_correct = ?,
         feedback_incorrect = ?,
         updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
      [
        'evidence and inference',
        'Students should demonstrate understanding of textual evidence and make logical inferences based on the passage.',
        'Excellent work! You correctly identified the answer by using evidence from the text.',
        'Not quite. Review the passage again and look for key details that support the correct answer.',
        questionId
      ]
    );

    console.log(`✅ Updated ${updateResult.affectedRows} row(s)`);

    // Verify the update
    console.log('\n🔍 Verifying the update...');
    
    const [rows] = await connection.execute(
      `SELECT 
         id,
         question_text,
         standard_focus,
         content_focus,
         feedback_correct,
         feedback_incorrect,
         updated_at
       FROM questions
       WHERE id = ?`,
      [questionId]
    );

    if (rows.length > 0) {
      const question = rows[0];
      console.log('\n✅ Question data after update:');
      console.log('─'.repeat(80));
      console.log(`ID: ${question.id}`);
      console.log(`Question Text: ${question.question_text.substring(0, 50)}...`);
      console.log(`\nStandard Focus: ${question.standard_focus || 'NULL'}`);
      console.log(`Content Focus: ${question.content_focus || 'NULL'}`);
      console.log(`Feedback Correct: ${question.feedback_correct || 'NULL'}`);
      console.log(`Feedback Incorrect: ${question.feedback_incorrect || 'NULL'}`);
      console.log(`Updated At: ${question.updated_at}`);
      console.log('─'.repeat(80));
      
      if (question.standard_focus && question.content_focus && 
          question.feedback_correct && question.feedback_incorrect) {
        console.log('\n✅ SUCCESS! All optional fields have been populated.');
        console.log('\n📋 Next steps:');
        console.log('1. Refresh your browser (Ctrl+F5)');
        console.log('2. Edit question 3528');
        console.log('3. The optional fields should now show the test data');
        console.log('4. Click the Diagnostic button to verify');
      } else {
        console.log('\n⚠️  WARNING: Some fields are still NULL');
      }
    } else {
      console.log(`\n❌ Question ${questionId} not found`);
    }

  } catch (error) {
    console.error('\n❌ Error:', error.message);
    console.error('Stack:', error.stack);
  } finally {
    if (connection) {
      await connection.end();
      console.log('\n✅ Database connection closed');
    }
  }
}

// Run the test
testOptionalFields();
