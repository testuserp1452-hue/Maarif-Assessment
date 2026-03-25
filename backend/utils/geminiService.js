/**
 * Gemini AI Service for grading Short Answer and Essay questions
 * Uses Google's Gemini API to evaluate student responses based on DOK levels
 */

import { GoogleGenerativeAI } from '@google/generative-ai';

/**
 * Grade a student's answer using Gemini AI
 * @param {Object} params - Grading parameters
 * @param {string} params.questionText - The question text
 * @param {number} params.dokLevel - Depth of Knowledge level (1-4)
 * @param {string} params.description - Question description/instructions
 * @param {string} params.studentResponse - Student's answer text
 * @param {string} params.gradeLevel - Student's grade level (e.g., "Grade 1", "Grade 5")
 * @param {number} params.gradeId - Student's grade ID
 * @returns {Promise<{correct: number, reason: string}>} - Grading result (correct: 1 or 0, reason: explanation)
 */
export async function gradeAnswerWithAI({ questionText, dokLevel, description, studentResponse, gradeLevel = 'Unknown', gradeId = null }) {
  const apiKey = process.env.GEMINI_API_KEY;
  
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in environment variables');
  }

  if (!apiKey.trim()) {
    throw new Error('GEMINI_API_KEY is empty. Please add your Gemini API key to the .env file');
  }

  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    
    // Create a comprehensive prompt that considers DOK level and grade level
    const prompt = createGradingPrompt({
      questionText,
      dokLevel,
      description,
      studentResponse,
      gradeLevel,
      gradeId
    });

    // Try gemini-2.5-flash-lite first (recommended by user), then fallback to other models
    let model;
    let result;
    let response;
    let text;
    
    try {
      // Primary model: Gemini 2.5 Flash Lite
      model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash-lite' });
      result = await model.generateContent(prompt);
      response = await result.response;
      text = response.text();
    } catch (flashLiteError) {
      // If gemini-2.5-flash-lite fails, try gemini-1.5-pro
      if (flashLiteError.message?.includes('not found') || flashLiteError.message?.includes('404')) {
        console.log('gemini-2.5-flash-lite not available, trying gemini-1.5-pro...');
        try {
          model = genAI.getGenerativeModel({ model: 'gemini-1.5-pro' });
          result = await model.generateContent(prompt);
          response = await result.response;
          text = response.text();
        } catch (proError) {
          // If gemini-1.5-pro fails, try gemini-1.5-flash
          if (proError.message?.includes('not found') || proError.message?.includes('404')) {
            console.log('gemini-1.5-pro not available, trying gemini-1.5-flash...');
            try {
              model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });
              result = await model.generateContent(prompt);
              response = await result.response;
              text = response.text();
            } catch (flashError) {
              throw new Error('None of the Gemini models are available. Please check your API key and model access.');
            }
          } else {
            throw proError;
          }
        }
      } else {
        throw flashLiteError;
      }
    }

    // Parse the JSON response
    return parseAIResponse(text);
  } catch (error) {
    console.error('Error calling Gemini API:', error);
    
    // If it's an API key error, provide helpful message
    if (error.message?.includes('API_KEY') || error.message?.includes('api key')) {
      throw new Error('Invalid or missing Gemini API key. Please check your GEMINI_API_KEY in the .env file');
    }
    
    // If it's a model not found error, provide helpful message
    if (error.message?.includes('not found') || error.message?.includes('404')) {
      throw new Error('Gemini model not available. Please check that your API key has access to Gemini models. Tried: gemini-2.5-flash-lite, gemini-1.5-pro, gemini-1.5-flash');
    }
    
    throw new Error(`AI grading failed: ${error.message}`);
  }
}

/**
 * Generate a descriptive explanation of a question and its importance
 * @param {Object} params - Question parameters
 * @param {string} params.questionText - The question text
 * @param {string} params.questionType - Type of question (MCQ, TrueFalse, etc.)
 * @param {number} params.dokLevel - Depth of Knowledge level (1-4)
 * @param {string} params.subject - Subject name (optional)
 * @param {string} params.standard - Standard/competency (optional)
 * @returns {Promise<string>} - A 2-line descriptive text about the question and its importance
 */
export async function generateQuestionDescription({ questionText, questionType, dokLevel, subject, standard }) {
  const apiKey = process.env.GEMINI_API_KEY;
  
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in environment variables');
  }

  if (!apiKey.trim()) {
    throw new Error('GEMINI_API_KEY is empty. Please add your Gemini API key to the .env file');
  }

  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    
    const prompt = `You are an educational expert. Analyze the following question and provide a brief, informative description in exactly 2 lines.

**Question:** ${questionText}

**Question Type:** ${questionType || 'Multiple Choice'}
**DOK Level:** ${dokLevel || 'Not specified'}
${subject ? `**Subject:** ${subject}` : ''}
${standard ? `**Standard:** ${standard}` : ''}

**Your Task:**
Provide exactly 2 lines of descriptive text that:
1. First line: Briefly explains what this question is testing or asking about
2. Second line: Explains why this question is important for learning and skill development

**Requirements:**
- Keep each line concise (maximum 80 characters per line)
- Use clear, educational language
- Focus on learning value and importance
- Do not include the answer or hints
- Format as two separate lines, no bullet points or numbering

**Example Format:**
This question tests your understanding of basic mathematical operations and number relationships.
Mastering this concept is essential for solving more complex problems in algebra and real-world applications.

Now provide your 2-line description:`;

    // Try gemini-2.5-flash-lite first, then fallback to other models
    let model;
    let result;
    let response;
    let text;
    
    try {
      model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash-lite' });
      result = await model.generateContent(prompt);
      response = await result.response;
      text = response.text();
    } catch (flashLiteError) {
      if (flashLiteError.message?.includes('not found') || flashLiteError.message?.includes('404')) {
        console.log('gemini-2.5-flash-lite not available, trying gemini-1.5-pro...');
        try {
          model = genAI.getGenerativeModel({ model: 'gemini-1.5-pro' });
          result = await model.generateContent(prompt);
          response = await result.response;
          text = response.text();
        } catch (proError) {
          if (proError.message?.includes('not found') || proError.message?.includes('404')) {
            console.log('gemini-1.5-pro not available, trying gemini-1.5-flash...');
            try {
              model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });
              result = await model.generateContent(prompt);
              response = await result.response;
              text = response.text();
            } catch (flashError) {
              throw new Error('None of the Gemini models are available. Please check your API key and model access.');
            }
          } else {
            throw proError;
          }
        }
      } else {
        throw flashLiteError;
      }
    }

    // Clean up the response - remove markdown, extra whitespace, and ensure 2 lines
    let cleanedText = text.trim();
    
    // Remove markdown code blocks if present
    cleanedText = cleanedText.replace(/```[\s\S]*?```/g, '').trim();
    
    // Split into lines and take first 2 meaningful lines
    const lines = cleanedText.split('\n')
      .map(line => line.trim())
      .filter(line => line.length > 0)
      .slice(0, 2);
    
    // If we have less than 2 lines, pad with a generic message
    while (lines.length < 2) {
      lines.push('This question helps develop critical thinking and problem-solving skills.');
    }
    
    // Join with line break
    return lines.join('\n');
  } catch (error) {
    console.error('Error generating question description:', error);
    
    // Fallback description
    return `This question tests your understanding of key concepts in this subject.\nMastering this topic is important for building a strong foundation in your studies.`;
  }
}

const ALIGNMENT_TEXT_MAX = 1500;

/**
 * Batch check question alignment: content vs claimed grade, difficulty, DOK (and Lexile for English).
 * @param {Array<{id: number, questionText: string, questionType: string, options?: string[], gradeName: string, difficultyLevel: number, dokLevel: number|null, subjectName: string}>} questions - Up to 50 questions
 * @returns {Promise<{results: Array<{aligned: boolean, severity: string, reason: string, suggestedDifficulty: number|null, suggestedDok: number|null, suggestedLexile: number|null}>}>}
 */
export async function checkQuestionAlignmentBatch(questions) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    throw new Error('GEMINI_API_KEY is not configured in environment variables');
  }

  if (!Array.isArray(questions) || questions.length === 0) {
    return { results: [] };
  }

  const genAI = new GoogleGenerativeAI(apiKey);

  const items = questions.map((q, idx) => {
    const rawText = (q.questionText || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    const questionText = rawText.length > ALIGNMENT_TEXT_MAX ? rawText.substring(0, ALIGNMENT_TEXT_MAX) + '...' : rawText;
    const options = Array.isArray(q.options) && q.options.length > 0 ? q.options : null;
    const subjectName = (q.subjectName || '').trim();
    const isEnglish = subjectName.toLowerCase().includes('english');
    return {
      index: idx,
      id: q.id,
      questionText,
      questionType: q.questionType || 'MCQ',
      options,
      gradeName: q.gradeName || 'Unknown',
      difficultyLevel: q.difficultyLevel,
      dokLevel: q.dokLevel,
      subjectName: subjectName || 'Unknown',
      isEnglish
    };
  });

  const questionsBlock = items.map((item) => {
    let block = `--- Question ${item.index} (id: ${item.id}) ---
Subject: ${item.subjectName} (${item.isEnglish ? 'English - provide suggestedLexile' : 'not English - suggestedLexile null'})
Grade: ${item.gradeName}
Claimed difficulty (Growth Metric 100-350): ${item.difficultyLevel}
Claimed DOK (1-4): ${item.dokLevel == null ? 'not set' : item.dokLevel}
Question type: ${item.questionType}
Question text: ${item.questionText}`;
    if (item.options && item.options.length > 0) {
      block += `\nOptions: ${item.options.map((o, i) => `[${i}] ${o}`).join(' | ')}`;
    }
    return block;
  }).join('\n\n');

  const prompt = `You are an expert in educational assessment and alignment. For each question below, evaluate whether the QUESTION CONTENT is appropriate for the claimed grade, difficulty level, and DOK. Consider: grade-appropriateness, cognitive demand (DOK 1=recall, 2=skills/concepts, 3=strategic thinking, 4=extended thinking), and difficulty (100-150 easy, 151-200 medium, 201-250 hard, 251-350 very hard).

If the content does NOT match the claimed metadata (e.g. "2+2=?" tagged as Grade 8, difficulty 347, DOK 4), set aligned=false, severity to "warning" or "misaligned", explain in reason, and provide suggestedDifficulty (100-350), suggestedDok (1-4), and suggestedGrade (string like "Grade 1", "Grade 5", "Grade 12" - the grade level the content is appropriate for). For questions where subject is English, also provide suggestedLexile (K12 scale, 0-1700 typical). For non-English, set suggestedLexile to null.

Respond with ONLY a single JSON object (no markdown, no code fence) with exactly this structure:
{"results":[{"aligned":true|false,"severity":"aligned"|"warning"|"misaligned","reason":"...","suggestedDifficulty":null|number,"suggestedDok":null|number,"suggestedLexile":null|number,"suggestedGrade":null|"Grade N"}, ...]}

The "results" array must have exactly ${items.length} elements in the same order as the questions below (index 0 = first question, etc.). For each element: aligned (boolean), severity (string), reason (string), suggestedDifficulty (number or null), suggestedDok (1-4 or null), suggestedLexile (number or null; only for English), suggestedGrade (string like "Grade 1" or null).

Questions:

${questionsBlock}`;

  let model;
  let result;
  let response;
  let text;
  try {
    model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash-lite' });
    result = await model.generateContent(prompt);
    response = await result.response;
    text = response.text();
  } catch (flashLiteError) {
    if (flashLiteError.message?.includes('not found') || flashLiteError.message?.includes('404')) {
      try {
        model = genAI.getGenerativeModel({ model: 'gemini-1.5-pro' });
        result = await model.generateContent(prompt);
        response = await result.response;
        text = response.text();
      } catch (proError) {
        if (proError.message?.includes('not found') || proError.message?.includes('404')) {
          model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });
          result = await model.generateContent(prompt);
          response = await result.response;
          text = response.text();
        } else {
          throw proError;
        }
      }
    } else {
      throw flashLiteError;
    }
  }

  let jsonText = (text || '').trim();
  jsonText = jsonText.replace(/```json\n?/g, '').replace(/```\n?/g, '');
  const objMatch = jsonText.match(/\{[\s\S]*\}/);
  if (objMatch) jsonText = objMatch[0];

  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch (e) {
    console.error('Alignment batch parse error:', e);
    console.error('Raw response:', text?.substring(0, 500));
    throw new Error('AI alignment check returned invalid JSON. Please try again.');
  }

  const results = Array.isArray(parsed.results) ? parsed.results : [];
  const normalized = items.map((_, idx) => {
    const r = results[idx] || {};
    const suggestedGradeRaw = r.suggestedGrade;
    const suggestedGrade = typeof suggestedGradeRaw === 'string' && /^Grade\s+\d{1,2}$/i.test(suggestedGradeRaw.trim()) ? suggestedGradeRaw.trim() : null;
    return {
      aligned: !!r.aligned,
      severity: r.severity === 'warning' || r.severity === 'misaligned' ? r.severity : (r.aligned ? 'aligned' : 'misaligned'),
      reason: typeof r.reason === 'string' ? r.reason : '',
      suggestedDifficulty: typeof r.suggestedDifficulty === 'number' && r.suggestedDifficulty >= 100 && r.suggestedDifficulty <= 350 ? r.suggestedDifficulty : null,
      suggestedDok: typeof r.suggestedDok === 'number' && r.suggestedDok >= 1 && r.suggestedDok <= 4 ? r.suggestedDok : null,
      suggestedLexile: typeof r.suggestedLexile === 'number' && r.suggestedLexile >= 0 && r.suggestedLexile <= 2000 ? r.suggestedLexile : null,
      suggestedGrade
    };
  });

  return { results: normalized };
}

/**
 * Extract the first complete JSON object from a string (handles trailing text or truncated JSON).
 * Uses brace matching and skips braces inside string literals.
 * @param {string} str
 * @returns {string}
 */
function extractFirstJsonObject(str) {
  if (!str || typeof str !== 'string') return str;
  const start = str.indexOf('{');
  if (start === -1) return str;
  let depth = 0;
  let i = start;
  const len = str.length;
  while (i < len) {
    const ch = str[i];
    if (ch === '"') {
      i++;
      while (i < len) {
        if (str[i] === '\\') { i += 2; continue; }
        if (str[i] === '"') { i++; break; }
        i++;
      }
      continue;
    }
    if (ch === "'") {
      i++;
      while (i < len) {
        if (str[i] === '\\') { i += 2; continue; }
        if (str[i] === "'") { i++; break; }
        i++;
      }
      continue;
    }
    if (ch === '{') { depth++; i++; continue; }
    if (ch === '}') {
      depth--;
      i++;
      if (depth === 0) return str.slice(start, i);
      continue;
    }
    i++;
  }
  return str;
}

/**
 * Try to salvage truncated remediation JSON (e.g. response cut off inside a string value).
 * @param {string} jsonText
 * @returns {object|null}
 */
function trySalvageTruncatedRemediationJson(jsonText) {
  const trimmed = jsonText.trim();
  const attempts = [
    trimmed + '"}',
    trimmed + '}',
    trimmed.replace(/,?\s*"remediatedFeedbackIncorrect"\s*:\s*"[^"]*$/, '') + '}',
    trimmed.replace(/,?\s*"remediatedFeedbackCorrect"\s*:\s*"[^"]*$/, '') + '}'
  ];
  for (const s of attempts) {
    try {
      const parsed = JSON.parse(s);
      if (parsed && typeof parsed === 'object') return parsed;
    } catch (_) {
      /* ignore */
    }
  }
  return null;
}

/**
 * Refactor a question so it aligns with the question's INTENDED target (grade, DOK, difficulty, Lexile).
 * The AI must SELF-VERIFY: only return the refactored question if it actually aligns with the target.
 * If the refactored question would still not align, return canRefactor: false and a reason so the user can apply alignment suggestions instead.
 * @param {Object} question - { questionText, questionType, options?, correctAnswer?, feedbackCorrect?, feedbackIncorrect?, gradeName?, difficultyLevel?, dokLevel?, subjectName? }
 * @param {Object} target - { gradeName, difficultyLevel, dokLevel, lexile? } the question's INTENDED target (from question metadata)
 * @returns {Promise<{ canRefactor: boolean, reason?: string, remediatedQuestionText?: string, remediatedOptions?: string[], remediatedCorrectAnswer?: string, remediatedFeedbackCorrect?: string, remediatedFeedbackIncorrect?: string }>}
 */
export async function remediateQuestion(question, target) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    throw new Error('GEMINI_API_KEY is not configured in environment variables');
  }

  const rawText = (question.questionText || '').replace(/<[^>]*>/g, ' ').trim();
  const questionText = rawText.length > 2000 ? rawText.substring(0, 2000) + '...' : rawText;
  const options = Array.isArray(question.options) && question.options.length > 0 ? question.options : null;
  const subjectName = (question.subjectName || '').trim();
  const isEnglish = subjectName.toLowerCase().includes('english');
  const targetGrade = target.gradeName || question.gradeName || 'Unknown';
  const targetDifficulty = target.difficultyLevel != null ? target.difficultyLevel : question.difficultyLevel;
  const targetDok = target.dokLevel != null ? target.dokLevel : question.dokLevel;
  const targetLexile = target.lexile != null ? target.lexile : (isEnglish ? null : null);

  let optionsBlock = '';
  if (options && options.length > 0) {
    optionsBlock = `\nCurrent options (preserve question type; you may replace with new options that fit the target): ${options.map((o, i) => `[${i}] ${o}`).join(' | ')}`;
  }
  const lexileInstruction = isEnglish && targetLexile != null
    ? ` Target Lexile: ${targetLexile}L (K12 scale). Refactor so reading complexity matches this Lexile.`
    : '';

  const prompt = `You are an expert in educational assessment. A question was flagged as misaligned: its CONTENT does not match the question's INTENDED target (grade, DOK, difficulty). The question is SUPPOSED to be for the target below.

CRITICAL - MUST REJECT (canRefactor: false) in these cases. Do not output a refactored question:
1. QUESTION TYPE vs DOK: If the question type is True/False or MCQ and the target DOK is 3 or 4, you MUST output canRefactor: false. True/False and simple MCQ cannot support DOK 3 (strategic thinking) or DOK 4 (extended thinking)—those require Essay or Short Answer. Reason: "True/False (or MCQ) cannot support DOK ${targetDok}. Please apply the suggested grade/DOK or change question type to Essay/Short Answer."
2. SUBJECT: The refactored content MUST stay in the same subject. This question's subject is: ${subjectName}. If to meet the target you would write content from a different subject (e.g. Maths question but ecology content), you MUST output canRefactor: false. Reason: "Refactoring would change the subject (e.g. to Science). Please apply the suggested grade/DOK or keep the question in ${subjectName}."

Your task:
1. If either rule above applies → output canRefactor: false and the reason. Do not refactor.
2. Otherwise, REFACTOR the question so the NEW question is fully aligned with the INTENDED TARGET, staying in subject ${subjectName} and keeping the same question type.
3. SELF-VERIFY (STRICT): Before outputting canRefactor: true, apply the SAME alignment criteria our system uses:
   - GRADE: Is the content (vocabulary, topic, curriculum) actually taught at ${targetGrade}?
   - DOK: Does the cognitive demand match DOK ${targetDok}? (DOK 1=recall, 2=skills/concepts, 3=strategic thinking, 4=extended thinking.) The question TYPE must support this DOK (True/False only supports DOK 1-2).
   - DIFFICULTY: Does the difficulty (${targetDifficulty}) match the actual effort required?
   If ANY of these would fail in an alignment check, you MUST output canRefactor: false and explain in "reason".
4. If your refactored question DOES align (same subject, same type, correct grade/DOK/difficulty) → output canRefactor: true and the full refactored question. Keep feedback strings SHORT (1-2 sentences).
5. If your refactored question DOES NOT align → output canRefactor: false and a short "reason".

INTENDED TARGET (the refactored question must align to this):
- Target grade: ${targetGrade}
- Target difficulty (Growth Metric 100-350): ${targetDifficulty}
- Target DOK (1-4): ${targetDok}${lexileInstruction}

Refactoring rules:
- For True/False: remediatedOptions must be exactly ["True", "False"]; remediatedCorrectAnswer must be exactly "true" or "false" (lowercase).
- For MCQ: remediatedCorrectAnswer can be the 0-based index as string ("0", "1", ...).
- Keep remediatedFeedbackCorrect and remediatedFeedbackIncorrect to 1-2 short sentences each.
- Only output canRefactor: true if the refactored question would pass a strict alignment check for ${targetGrade}, difficulty ${targetDifficulty}, DOK ${targetDok}, and stays in subject ${subjectName} with the same question type.

Question type: ${question.questionType || 'MCQ'}
Subject: ${subjectName}
Current question text (may be far off target): ${questionText}${optionsBlock}
${question.correctAnswer != null ? `Current correct answer: ${String(question.correctAnswer).slice(0, 300)}` : ''}
${question.feedbackCorrect ? `Correct feedback (adapt for new question): ${question.feedbackCorrect}` : ''}
${question.feedbackIncorrect ? `Incorrect feedback (adapt for new question): ${question.feedbackIncorrect}` : ''}

Respond with ONLY a single JSON object. No text before or after. Choose ONE of these two shapes:

Shape A (refactoring succeeded and aligns):
{"canRefactor":true,"remediatedQuestionText":"...","remediatedOptions":["True","False"] or ["..."],"remediatedCorrectAnswer":"true" or "false" or "0","remediatedFeedbackCorrect":"Short feedback.","remediatedFeedbackIncorrect":"Short feedback."}

Shape B (refactoring cannot meet target):
{"canRefactor":false,"reason":"Short explanation; ask user to apply suggested grade/DOK or change question type or subject."}

You MUST self-verify: After generating a refactored question, ask: Does it align with ${targetGrade}, DOK ${targetDok}, difficulty ${targetDifficulty}, and subject ${subjectName}, and does the question type support this DOK? If no, output canRefactor: false. Only output canRefactor: true if the refactored question would pass a full alignment check.`;

  const genAI = new GoogleGenerativeAI(apiKey);
  let model;
  let result;
  let response;
  let text;
  try {
    model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash-lite' });
    result = await model.generateContent(prompt);
    response = await result.response;
    text = response.text();
  } catch (flashLiteError) {
    if (flashLiteError.message?.includes('not found') || flashLiteError.message?.includes('404')) {
      try {
        model = genAI.getGenerativeModel({ model: 'gemini-1.5-pro' });
        result = await model.generateContent(prompt);
        response = await result.response;
        text = response.text();
      } catch (proError) {
        if (proError.message?.includes('not found') || proError.message?.includes('404')) {
          model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });
          result = await model.generateContent(prompt);
          response = await result.response;
          text = response.text();
        } else {
          throw proError;
        }
      }
    } else {
      throw flashLiteError;
    }
  }

  let jsonText = (text || '').trim();
  jsonText = jsonText.replace(/```json\n?/g, '').replace(/```\n?/g, '');
  // Extract first complete JSON object (handles trailing text or truncation)
  jsonText = extractFirstJsonObject(jsonText);

  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch (e) {
    // If parse failed, try salvaging truncated JSON (e.g. cut off inside remediatedFeedbackIncorrect)
    const salvage = trySalvageTruncatedRemediationJson(jsonText);
    if (salvage) {
      parsed = salvage;
    } else {
      console.error('Remediation parse error:', e);
      console.error('Raw response (first 800 chars):', (text || '').substring(0, 800));
      throw new Error('AI remediation returned invalid JSON. Please try again.');
    }
  }

  if (parsed.canRefactor === false && typeof parsed.reason === 'string') {
    return { canRefactor: false, reason: parsed.reason.trim() };
  }

  const questionType = (question.questionType || 'MCQ').toString();
  let remediatedCorrectAnswer = typeof parsed.remediatedCorrectAnswer === 'string' ? parsed.remediatedCorrectAnswer : (parsed.remediatedCorrectAnswer === null ? null : question.correctAnswer);
  let remediatedOptions = Array.isArray(parsed.remediatedOptions) ? parsed.remediatedOptions : (options ? [...options] : null);

  if (questionType === 'TrueFalse') {
    remediatedOptions = ['True', 'False'];
    if (remediatedCorrectAnswer != null && remediatedCorrectAnswer !== '') {
      const normalized = String(remediatedCorrectAnswer).trim().toLowerCase();
      if (normalized === 'true' || normalized === 'false') {
        remediatedCorrectAnswer = normalized;
      } else if (normalized === '1' || normalized === '0') {
        remediatedCorrectAnswer = normalized === '1' ? 'true' : 'false';
      } else if (String(remediatedCorrectAnswer).trim() === 'True' || String(remediatedCorrectAnswer).trim() === 'False') {
        remediatedCorrectAnswer = String(remediatedCorrectAnswer).trim().toLowerCase();
      } else {
        const orig = question.correctAnswer != null ? String(question.correctAnswer).trim().toLowerCase() : '';
        remediatedCorrectAnswer = (orig === 'true' || orig === 'false') ? orig : 'true';
      }
    } else {
      const orig = question.correctAnswer != null ? String(question.correctAnswer).trim().toLowerCase() : '';
      remediatedCorrectAnswer = (orig === 'true' || orig === 'false') ? orig : 'true';
    }
  }

  return {
    canRefactor: true,
    remediatedQuestionText: typeof parsed.remediatedQuestionText === 'string' ? parsed.remediatedQuestionText : questionText,
    remediatedOptions,
    remediatedCorrectAnswer,
    remediatedFeedbackCorrect: typeof parsed.remediatedFeedbackCorrect === 'string' ? parsed.remediatedFeedbackCorrect : (question.feedbackCorrect ?? null),
    remediatedFeedbackIncorrect: typeof parsed.remediatedFeedbackIncorrect === 'string' ? parsed.remediatedFeedbackIncorrect : (question.feedbackIncorrect ?? null)
  };
}

/**
 * Refactor a duplicate question so it is unique: reword question text (and options if needed) while keeping
 * same type, same grade level, and same skill/meaning. Used when duplicate detection blocks creation.
 * @param {Object} question - { questionText, questionType, options?, correctAnswer?, gradeName?, subjectName? }
 * @returns {Promise<{ remediatedQuestionText: string, remediatedOptions?: string[], remediatedCorrectAnswer?: string }>}
 */
export async function refactorDuplicateQuestion(question) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    throw new Error('GEMINI_API_KEY is not configured in environment variables');
  }

  const rawText = (question.questionText || '').replace(/<[^>]*>/g, ' ').trim();
  const questionText = rawText.length > 2000 ? rawText.substring(0, 2000) + '...' : rawText;
  const options = Array.isArray(question.options) && question.options.length > 0 ? question.options : null;
  const questionType = (question.questionType || 'MCQ').toString();
  const gradeName = (question.gradeName || '').trim() || 'Unknown';
  const subjectName = (question.subjectName || '').trim();

  let optionsBlock = '';
  if (options && options.length > 0) {
    optionsBlock = `\nCurrent options (you may reword to make the question unique; keep same number and same correct answer): ${options.map((o, i) => `[${i}] ${o}`).join(' | ')}`;
  }

  const prompt = `You are an expert in educational assessment. A question was rejected because it already exists in the bank (exact same type, text, grade, and options). Your task is to REFACTOR it so it becomes UNIQUE while keeping the same question type, same grade level (${gradeName}), and same subject (${subjectName}), and testing the same skill or concept.

CRITICAL RULES:
1. Always reword the question text so it is clearly different from the original but still asks the same thing (same skill/concept). Change wording, sentence structure, or context slightly.
2. For MCQ or MultipleSelect: you MUST output "remediatedOptions" as an array of strings. Each option MUST be rephrased so it is different from the original—do NOT copy the same option text. Keep the same number of options and the same correct answer index (remediatedCorrectAnswer). Example: if correct answer is index 0, the first option in remediatedOptions must still be the correct one (reworded).
3. For TrueFalse: output remediatedOptions as exactly ["True","False"] and remediatedCorrectAnswer "true" or "false".
4. For Fill-in-the-blank: reword the stem and optionally the blank options; preserve the same correct answers.
5. Output ONLY a single JSON object. No markdown, no explanation. Include remediatedQuestionText (string), and for MCQ/MultipleSelect/TrueFalse always include remediatedOptions (array of strings) and remediatedCorrectAnswer.
6. Keep the refactored question appropriate for ${gradeName} and subject ${subjectName}.

Question type: ${questionType}
Subject: ${subjectName}
Grade: ${gradeName}
Current question text: ${questionText}${optionsBlock}
${question.correctAnswer != null ? `Current correct answer (index or true/false): ${String(question.correctAnswer).slice(0, 200)}` : ''}

Respond with ONLY a single JSON object. No text before or after.
Example for MCQ: {"remediatedQuestionText":"Reworded question...","remediatedOptions":["First choice rephrased","Second choice rephrased","Third choice rephrased","Fourth choice rephrased"],"remediatedCorrectAnswer":"0"}
For True/False: {"remediatedQuestionText":"...","remediatedOptions":["True","False"],"remediatedCorrectAnswer":"true"}
For Short Answer/Essay: {"remediatedQuestionText":"Reworded question here..."}`;

  const genAI = new GoogleGenerativeAI(apiKey);
  let model;
  let result;
  let response;
  let text;
  try {
    model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash-lite' });
    result = await model.generateContent(prompt);
    response = await result.response;
    text = response.text();
  } catch (flashLiteError) {
    if (flashLiteError.message?.includes('not found') || flashLiteError.message?.includes('404')) {
      try {
        model = genAI.getGenerativeModel({ model: 'gemini-1.5-pro' });
        result = await model.generateContent(prompt);
        response = await result.response;
        text = response.text();
      } catch (proError) {
        if (proError.message?.includes('not found') || proError.message?.includes('404')) {
          model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });
          result = await model.generateContent(prompt);
          response = await result.response;
          text = response.text();
        } else {
          throw proError;
        }
      }
    } else {
      throw flashLiteError;
    }
  }

  let jsonText = (text || '').trim();
  jsonText = jsonText.replace(/```json\n?/g, '').replace(/```\n?/g, '');
  jsonText = extractFirstJsonObject(jsonText);

  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch (e) {
    console.error('Refactor duplicate parse error:', e);
    throw new Error('AI refactor returned invalid JSON. Please try again.');
  }

  // Normalize remediatedOptions to array of strings; for MCQ/MultipleSelect prefer AI output, fallback to original only if missing
  let remediatedOptions = null;
  if (Array.isArray(parsed.remediatedOptions) && parsed.remediatedOptions.length > 0) {
    remediatedOptions = parsed.remediatedOptions.map(o => (o != null && typeof o === 'string' ? o : String(o)));
  }
  if (!remediatedOptions && options && options.length > 0) {
    remediatedOptions = options.map(o => (o != null && typeof o === 'string' ? o : String(o)));
  }
  let remediatedCorrectAnswer = parsed.remediatedCorrectAnswer != null ? String(parsed.remediatedCorrectAnswer) : (question.correctAnswer != null ? String(question.correctAnswer) : null);
  if (questionType === 'TrueFalse' && remediatedCorrectAnswer) {
    remediatedCorrectAnswer = remediatedCorrectAnswer.trim().toLowerCase();
    if (remediatedCorrectAnswer !== 'true' && remediatedCorrectAnswer !== 'false') {
      remediatedCorrectAnswer = question.correctAnswer != null ? String(question.correctAnswer).trim().toLowerCase() : 'true';
    }
  }

  return {
    remediatedQuestionText: typeof parsed.remediatedQuestionText === 'string' ? parsed.remediatedQuestionText : questionText,
    remediatedOptions: remediatedOptions || undefined,
    remediatedCorrectAnswer: remediatedCorrectAnswer || undefined
  };
}

/**
 * Create a grading prompt for Gemini AI
 * The prompt emphasizes DOK level requirements and grade-appropriate expectations
 */
function createGradingPrompt({ questionText, dokLevel, description, studentResponse, gradeLevel = 'Unknown', gradeId = null }) {
  const dokLevelDescriptions = {
    1: 'Recall and Reproduction - Basic recall of facts, terms, or simple procedures. Simple one-step processes.',
    2: 'Skills and Concepts - Application of information, conceptual understanding, use of multiple steps.',
    3: 'Strategic Thinking - Complex reasoning, planning, using evidence, abstract thinking, multi-step problem-solving.',
    4: 'Extended Thinking - Investigation, research, complex reasoning over time, multiple sources, real-world application.'
  };

  const dokDescription = dokLevelDescriptions[dokLevel] || 'Unknown DOK level';
  
  // Determine grade level expectations
  const gradeNum = gradeId || (gradeLevel.match(/\d+/) ? parseInt(gradeLevel.match(/\d+/)[0]) : null);
  const isEarlyElementary = gradeNum && gradeNum <= 3;
  const isElementary = gradeNum && gradeNum <= 5;
  const isMiddleSchool = gradeNum && gradeNum >= 6 && gradeNum <= 8;
  const isHighSchool = gradeNum && gradeNum >= 9;

  return `You are an expert educational assessor evaluating a student's answer. Your task is to be FAIR, ENCOURAGING, and GRADE-APPROPRIATE.

**Question:** ${questionText}

**Student's Grade Level:** ${gradeLevel}${gradeNum ? ` (Grade ${gradeNum})` : ''}

**DOK Level:** ${dokLevel} - ${dokDescription}

**Instructions/Description:** ${description || 'No specific instructions provided.'}

**Student's Response:** ${studentResponse}

**CRITICAL GRADING GUIDELINES:**

1. **MANDATORY VALIDATION - Answer Must Address the Question:**
   - FIRST, check if the student's response is MEANINGFUL and actually ANSWERS the question asked.
   - REJECT answers that:
     * Are just copies or near-copies of the question text itself (e.g. the student only repeated or rephrased the question with NO substantive answer)
     * Are random text, gibberish, or unrelated to the question
     * Do not attempt to answer what was asked (e.g., repeating "What happened at the beginning?" instead of answering)
     * Are ONLY the question rephrased or repeated with minor changes and no actual content answering it
   - IMPORTANT - "Copy" means the answer adds NOTHING: no specific thing, no example, no explanation. If the student names or describes something that answers the question (e.g. "nest", "food", "water", "the character went to the store"), that is NOT a copy even if they use words from the question (e.g. "bird", "live"). Only use the "copy of question" reason when the response is literally or almost entirely the question repeated with no substantive answer.
   - For an answer to be CORRECT, it must provide NEW information that answers the question, not just echo the question.
   - Example REJECT (true copy): Q: "What happened at the beginning?" A: "What happened at the beginning of the story?" → INCORRECT
   - Example ACCEPT (not a copy): Q: "What is one thing a bird needs to live?" A: "The bird usually requires their nest to live as it is their home where they keep their eggs." → This ADDRESSES the question (nest); evaluate for correctness. Do NOT say it is a copy.
   - Example ACCEPT: Q: "What happened at the beginning?" A: "The story started with a little girl finding a magic key." → CORRECT

2. **Grade-Appropriate Expectations:**
${isEarlyElementary ? `   - This is an EARLY ELEMENTARY student (Grade ${gradeNum}). Expect simple, age-appropriate responses.
   - For Grade ${gradeNum}, DOK Level ${dokLevel} expectations should be ADJUSTED DOWNWARD.
   - A simple, direct answer that addresses the question is often sufficient, even for DOK Level ${dokLevel}.
   - Do NOT expect complex reasoning, detailed explanations, or sophisticated language from Grade ${gradeNum} students.` : ''}
${isElementary && !isEarlyElementary ? `   - This is an ELEMENTARY student (Grade ${gradeNum}). Expect age-appropriate responses.
   - For Grade ${gradeNum}, DOK Level ${dokLevel} expectations should be MODERATELY ADJUSTED.
   - Simple explanations and basic reasoning are acceptable, even for higher DOK levels.` : ''}
${isMiddleSchool ? `   - This is a MIDDLE SCHOOL student (Grade ${gradeNum}). Expect developing reasoning skills.
   - DOK Level ${dokLevel} expectations apply, but be understanding of developing skills.` : ''}
${isHighSchool ? `   - This is a HIGH SCHOOL student (Grade ${gradeNum}). Full DOK Level ${dokLevel} expectations apply.` : ''}

3. **Lenient Grading Standard (50% Rule) - ONLY for Valid Answers:**
   - The 50% rule ONLY applies to answers that pass the mandatory validation above.
   - For answers that actually address the question: mark as CORRECT (correct: 1) if they demonstrate AT LEAST 50% understanding.
   - Even partial understanding or partially correct answers that address the question should be marked as CORRECT.
   - Mark as INCORRECT (correct: 0) if the answer fails validation (copies question, off-topic, gibberish) OR shows no understanding of the topic.

4. **DOK Level Expectations Adjusted for Grade:**
   - DOK Level 1: Simple recall is sufficient. For Grade ${gradeNum || 'any'}, a basic fact or simple answer is acceptable.
   - DOK Level 2: Basic application or simple explanation. For Grade ${gradeNum || 'any'}, a simple reason or basic connection is acceptable.
   - DOK Level 3: Strategic thinking. For Grade ${gradeNum || 'any'}, expect basic reasoning, not complex analysis.
   - DOK Level 4: Extended thinking. For Grade ${gradeNum || 'any'}, expect some evidence or reasoning, not research-level depth.

5. **Feedback Guidelines:**
   - NEVER use phrases like "try again", "retry", "attempt again", or "you can change your answer".
   - Students CANNOT edit their answers after submission.
   - Provide CONSTRUCTIVE feedback that acknowledges what they got right.
   - If marking as correct, provide ENCOURAGING feedback.
   - Use the "copy of the question" message ONLY when the response truly adds no substantive answer (just the question repeated). If the student gave a real answer (named something, explained something) that addresses the question, use a different reason for INCORRECT (e.g. incomplete, inaccurate) or mark CORRECT—do NOT say their answer is a copy of the question.

**Your Task:**
Evaluate the student's response following this ORDER:
1. FIRST: Check if the answer passes MANDATORY VALIDATION. Only treat as "copy of question" if the response adds NO substantive content (no specific thing, example, or explanation)—not just because it contains words from the question.
2. SECOND: If it passes validation, apply the 50% understanding rule with grade-appropriate expectations
3. Mark as INCORRECT if it fails step 1, regardless of any keywords or partial matches. Use the "copy of question text" reason ONLY when the student literally or almost entirely repeated the question with no answer.

**Response Format:**
You MUST respond with ONLY a valid JSON object in this exact format:
{
  "correct": 1,
  "reason": "Brief, encouraging explanation (1-2 lines). Do NOT say 'try again' or 'retry'."
}

Where:
- "correct" is either 1 (acceptable/correct - ONLY if answer passes validation AND shows 50%+ understanding) or 0 (if answer fails validation OR shows no understanding)
- "reason" is a brief 1-2 line explanation. Use "Your answer appears to be a copy of the question text..." ONLY when the response is literally or almost entirely the question repeated with no substantive answer. For other INCORRECT answers use a different, specific reason (e.g. incomplete, inaccurate, off-topic).

**Example Responses:**

For a CORRECT answer (Grade 1, DOK 2):
{
  "correct": 1,
  "reason": "Great job! You identified your favorite color and gave a reason. Your answer shows good thinking for Grade 1."
}

For an INCORRECT answer (true copy—student only repeated the question with no answer):
{
  "correct": 0,
  "reason": "Your answer appears to be a copy of the question text. Please make sure to answer what is being asked, not repeat the question."
}

For an INCORRECT answer (student gave an answer but it was wrong or incomplete—do NOT use "copy" here):
{
  "correct": 0,
  "reason": "Your answer doesn't fully address the question. [Give a brief, specific reason based on content.]"
}

For an INCORRECT answer (off-topic/gibberish):
{
  "correct": 0,
  "reason": "Your answer doesn't address the question. Please provide a response that answers what was asked."
}

Now evaluate the student's response with STRICT validation first, then grade-appropriate, lenient standards. Provide your JSON response:`;
}

/**
 * Parse AI response and extract JSON
 * Handles cases where AI might add extra text before/after JSON
 */
function parseAIResponse(text) {
  try {
    // Try to find JSON in the response (might be wrapped in markdown code blocks or have extra text)
    let jsonText = text.trim();
    
    // Remove markdown code blocks if present
    jsonText = jsonText.replace(/```json\n?/g, '').replace(/```\n?/g, '');
    
    // Try to extract JSON object if there's extra text
    const jsonMatch = jsonText.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      jsonText = jsonMatch[0];
    }
    
    const parsed = JSON.parse(jsonText);
    
    // Validate structure
    if (typeof parsed.correct !== 'number' || (parsed.correct !== 0 && parsed.correct !== 1)) {
      throw new Error('Invalid "correct" value. Must be 0 or 1');
    }
    
    if (typeof parsed.reason !== 'string' || !parsed.reason.trim()) {
      throw new Error('Invalid or missing "reason" field');
    }
    
    return {
      correct: parsed.correct,
      reason: parsed.reason.trim()
    };
  } catch (error) {
    console.error('Error parsing AI response:', error);
    console.error('Raw AI response:', text);
    
    // Fallback: try to determine if it's correct based on keywords
    const lowerText = text.toLowerCase();
    const isCorrect = lowerText.includes('correct') || 
                     lowerText.includes('acceptable') || 
                     lowerText.includes('meets') ||
                     lowerText.includes('satisfactory');
    
    return {
      correct: isCorrect ? 1 : 0,
      reason: 'AI response parsing failed. Automatic fallback evaluation used. Original response: ' + text.substring(0, 200)
    };
  }
}

/**
 * Generate Focus Band recommendation for school growth snapshot
 * @param {Object} params - School data parameters
 * @param {Array} params.scoreBands - Array of score band data with label, value, percent, range
 * @param {number} params.totalStudents - Total number of students
 * @param {number} params.averageRIT - Average RIT score
 * @param {string} params.schoolName - School name
 * @returns {Promise<{focusBand: string, recommendation: string, priority: string}>}
 */
export async function generateFocusBandRecommendation({ scoreBands, totalStudents, averageRIT, schoolName }) {
  const apiKey = process.env.GEMINI_API_KEY;
  
  if (!apiKey || !apiKey.trim()) {
    // Fallback if AI is not configured
    const sorted = [...scoreBands].sort((a, b) => (b.value || 0) - (a.value || 0));
    const topBand = sorted[0];
    return {
      focusBand: topBand?.label || 'Medium',
      recommendation: `Focus on the ${topBand?.label || 'Medium'} growth band which has the highest number of students (${topBand?.value || 0} students, ${topBand?.percent || 0}%).`,
      priority: topBand?.value > totalStudents * 0.3 ? 'High' : 'Medium'
    };
  }

  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    
    const prompt = `You are an expert educational analyst. Analyze the following school performance data and provide a Focus Band recommendation.

**School Name:** ${schoolName || 'School'}
**Total Students:** ${totalStudents || 0}
**Average Growth Metric (RIT) Score:** ${averageRIT ? Math.round(averageRIT) : 'N/A'}

**Score Band Distribution:**
${JSON.stringify(scoreBands.map(b => ({
  band: b.label,
  range: b.range,
  students: b.value,
  percentage: b.percent
})), null, 2)}

**Your Task:**
Analyze this data and provide a JSON response with:
1. **focusBand**: The growth band that should be the primary focus (Very Low, Low, Medium, High, or Very High)
2. **recommendation**: A concise, actionable recommendation (2-3 sentences) explaining why this band should be the focus and what interventions might help
3. **priority**: The priority level (High, Medium, or Low) based on the distribution and impact

Consider:
- Which band has the most students needing attention?
- Which band represents the biggest opportunity for improvement?
- What would have the most impact on overall school performance?

Return ONLY valid JSON in this format:
{
  "focusBand": "Very Low",
  "recommendation": "Your recommendation here (2-3 sentences)",
  "priority": "High"
}`;

    let model;
    let result;
    let response;
    let text;
    
    try {
      model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash-lite' });
      result = await model.generateContent(prompt);
      response = await result.response;
      text = response.text();
    } catch (flashLiteError) {
      if (flashLiteError.message?.includes('not found') || flashLiteError.message?.includes('404')) {
        try {
          model = genAI.getGenerativeModel({ model: 'gemini-1.5-pro' });
          result = await model.generateContent(prompt);
          response = await result.response;
          text = response.text();
        } catch (proError) {
          if (proError.message?.includes('not found') || proError.message?.includes('404')) {
            model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });
            result = await model.generateContent(prompt);
            response = await result.response;
            text = response.text();
          } else {
            throw proError;
          }
        }
      } else {
        throw flashLiteError;
      }
    }

    let jsonText = (text || '').trim();
    jsonText = jsonText.replace(/```json\n?/g, '').replace(/```\n?/g, '');
    const jsonMatch = jsonText.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      jsonText = jsonMatch[0];
    }

    const parsed = JSON.parse(jsonText);
    
    return {
      focusBand: parsed.focusBand || 'Medium',
      recommendation: parsed.recommendation || 'Focus on improving overall student performance.',
      priority: parsed.priority || 'Medium'
    };
  } catch (error) {
    console.error('Error generating Focus Band recommendation:', error);
    // Fallback
    const sorted = [...scoreBands].sort((a, b) => (b.value || 0) - (a.value || 0));
    const topBand = sorted[0];
    return {
      focusBand: topBand?.label || 'Medium',
      recommendation: `Focus on the ${topBand?.label || 'Medium'} growth band which has the highest number of students (${topBand?.value || 0} students, ${topBand?.percent || 0}%).`,
      priority: topBand?.value > totalStudents * 0.3 ? 'High' : 'Medium'
    };
  }
}

/**
 * Generate comprehensive performance analysis for an assessment
 * @param {Object} params - Analysis parameters
 * @param {Array} params.responses - Array of question responses with details
 * @param {Object} params.statistics - Overall statistics (accuracy, RIT score, etc.)
 * @param {string} params.subjectName - Subject name
 * @param {string} params.studentName - Student name
 * @returns {Promise<{overallAnalysis: string[], strengths: string[], areasOfImprovement: string[], studyTips: string[]}>}
 */
export async function generatePerformanceAnalysis({ responses, statistics, subjectName, studentName }) {
  const apiKey = process.env.GEMINI_API_KEY;
  
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in environment variables');
  }

  if (!apiKey.trim()) {
    throw new Error('GEMINI_API_KEY is empty. Please add your Gemini API key to the .env file');
  }

  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    
    // Prepare response data for analysis
    const responseSummary = responses.map((r, idx) => ({
      questionNumber: r.questionNumber || idx + 1,
      isCorrect: r.isCorrect,
      difficulty: r.difficulty,
      questionType: r.questionType,
      questionText: r.questionText?.substring(0, 100) || 'N/A', // Truncate for prompt
      aiGradingFeedback: r.aiGradingResult?.reason || null
    }));

    const prompt = `You are an expert educational analyst. Analyze the following assessment performance data and provide a comprehensive, personalized analysis for ${studentName || 'the student'}.

**Student Name:** ${studentName || 'Student'}
**Subject:** ${subjectName || 'General'}

**Overall Statistics:**
- Total Questions: ${statistics.totalQuestions}
- Correct Answers: ${statistics.correctAnswers}
- Incorrect Answers: ${statistics.incorrectAnswers}
- Accuracy: ${statistics.accuracy}%
- Current Growth Metric (RIT) Score: ${statistics.currentRIT}
- Previous Growth Metric (RIT) Score: ${statistics.previousRIT || 'N/A'}

**Question-by-Question Performance:**
${JSON.stringify(responseSummary, null, 2)}

**Your Task:**
Provide a comprehensive performance analysis in the following JSON format. Use ${studentName || 'you'} (second person) instead of "the student" or "the student's":
{
  "overallAnalysis": [
    "Key point 1 about performance (e.g., 'You achieved an accuracy of ${statistics.accuracy}%, demonstrating strong understanding of core concepts')",
    "Key point 2 about performance (e.g., 'Your RIT score is ${statistics.currentRIT}, ${statistics.previousRIT ? (statistics.currentRIT > statistics.previousRIT ? 'showing improvement' : 'indicating areas for growth') : ''}')",
    "Key point 3 about specific patterns or observations (e.g., 'You excelled in questions involving [specific topic]')",
    "Key point 4 about areas needing attention (e.g., 'Questions requiring higher-order thinking (DOK Level 3+) need more practice')"
  ],
  "strengths": [
    "Specific strength 1 (e.g., 'Strong in algebraic problem-solving')",
    "Specific strength 2 (e.g., 'Excellent understanding of geometric concepts')",
    "Specific strength 3 (e.g., 'Good grasp of basic arithmetic operations')"
  ],
  "areasOfImprovement": [
    "Specific area 1 that needs improvement (be specific and actionable)",
    "Specific area 2 that needs improvement",
    "Specific area 3 that needs improvement"
  ],
  "studyTips": [
    "Study tip 1 (e.g., 'Review questions you answered incorrectly to understand the concepts better')",
    "Study tip 2 (e.g., 'Practice regularly with questions of varying difficulty levels')",
    "Study tip 3 (e.g., 'Focus on understanding the underlying principles rather than memorizing')",
    "Study tip 4 (e.g., 'Take advantage of adaptive learning - the system adjusts to your level')"
  ]
}

**Guidelines:**
- Use second person ("you", "your") to address ${studentName || 'the student'} directly
- Format overallAnalysis as an array of key points (not paragraphs)
- Each point should be concise, specific, and highlight important information
- Identify patterns in incorrect answers (e.g., specific question types, difficulty levels, topics)
- Identify strengths based on questions answered correctly, especially at higher difficulty levels
- Consider the difficulty progression and how performance changed over time
- Look for common mistakes or misconceptions
- Provide concrete, actionable study tips
- Focus on learning and improvement opportunities
- Be encouraging but honest about areas needing work
- Highlight important metrics (accuracy, RIT scores, trends) in the analysis points

**Response Format:**
You MUST respond with ONLY a valid JSON object. No markdown, no code blocks, just the JSON object.`;

    // Try gemini-2.5-flash-lite first, then fallback to other models
    let model;
    let result;
    let response;
    let text;
    
    try {
      model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash-lite' });
      result = await model.generateContent(prompt);
      response = await result.response;
      text = response.text();
    } catch (flashLiteError) {
      if (flashLiteError.message?.includes('not found') || flashLiteError.message?.includes('404')) {
        console.log('gemini-2.5-flash-lite not available, trying gemini-1.5-pro...');
        try {
          model = genAI.getGenerativeModel({ model: 'gemini-1.5-pro' });
          result = await model.generateContent(prompt);
          response = await result.response;
          text = response.text();
        } catch (proError) {
          if (proError.message?.includes('not found') || proError.message?.includes('404')) {
            console.log('gemini-1.5-pro not available, trying gemini-1.5-flash...');
            try {
              model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });
              result = await model.generateContent(prompt);
              response = await result.response;
              text = response.text();
            } catch (flashError) {
              throw new Error('None of the Gemini models are available. Please check your API key and model access.');
            }
          } else {
            throw proError;
          }
        }
      } else {
        throw flashLiteError;
      }
    }

    // Parse the JSON response
    let jsonText = text.trim();
    
    // Remove markdown code blocks if present
    jsonText = jsonText.replace(/```json\n?/g, '').replace(/```\n?/g, '');
    
    // Try to extract JSON object if there's extra text
    const jsonMatch = jsonText.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      jsonText = jsonMatch[0];
    }
    
    const parsed = JSON.parse(jsonText);
    
    // Validate structure
    if (!Array.isArray(parsed.overallAnalysis) || parsed.overallAnalysis.length === 0) {
      throw new Error('Invalid or missing "overallAnalysis" array');
    }
    
    if (!Array.isArray(parsed.strengths) || parsed.strengths.length === 0) {
      throw new Error('Invalid or missing "strengths" array');
    }
    
    if (!Array.isArray(parsed.areasOfImprovement) || parsed.areasOfImprovement.length === 0) {
      throw new Error('Invalid or missing "areasOfImprovement" array');
    }
    
    if (!Array.isArray(parsed.studyTips) || parsed.studyTips.length === 0) {
      throw new Error('Invalid or missing "studyTips" array');
    }
    
    return {
      overallAnalysis: parsed.overallAnalysis.map(item => item.trim()),
      strengths: parsed.strengths.map(item => item.trim()),
      areasOfImprovement: parsed.areasOfImprovement.map(item => item.trim()),
      studyTips: parsed.studyTips.map(item => item.trim())
    };
  } catch (error) {
    console.error('Error generating performance analysis:', error);
    
    // Fallback analysis
    const accuracy = statistics.accuracy || 0;
    const improvementAreas = [];
    const recommendations = [];
    
    if (accuracy < 50) {
      improvementAreas.push('Fundamental concepts need reinforcement');
      recommendations.push('Review basic concepts and practice foundational problems');
    } else if (accuracy < 75) {
      improvementAreas.push('Some concepts need more practice');
      recommendations.push('Focus on areas where mistakes were made and practice similar problems');
    }
    
    const strengths = accuracy >= 75 
      ? ['Strong overall performance', 'Good understanding of core concepts', 'Effective problem-solving skills']
      : accuracy >= 50
      ? ['Some areas of strength identified', 'Basic concepts understood']
      : ['Keep working hard - improvement is possible'];
    
    const analysisPoints = [
      `You completed ${statistics.totalQuestions} questions with an accuracy of ${accuracy}%`,
      accuracy >= 75 
        ? 'Great job! You\'re showing strong understanding of the material.'
        : accuracy >= 50
        ? 'Good effort! There are areas where you can improve.'
        : 'Keep practicing! Focus on understanding the concepts better.',
      statistics.previousRIT 
        ? `Your RIT score is ${statistics.currentRIT}${statistics.currentRIT > statistics.previousRIT ? ', showing improvement from your previous score of ' + statistics.previousRIT : ', compared to your previous score of ' + statistics.previousRIT}`
        : `Your current RIT score is ${statistics.currentRIT}`
    ];
    
    return {
      overallAnalysis: analysisPoints,
      strengths: strengths,
      areasOfImprovement: improvementAreas.length > 0 ? improvementAreas : ['Continue practicing to maintain and improve your skills'],
      studyTips: recommendations.length > 0 ? recommendations : ['Review questions you answered incorrectly', 'Practice regularly with questions of varying difficulty levels', 'Focus on understanding the underlying principles', 'Take advantage of adaptive learning']
    };
  }
}

/**
 * Generate AI-powered competency recommendations based on competency scores
 * @param {Object} params - Analysis parameters
 * @param {Array} params.competencyScores - Array of competency scores with details
 * @param {string} params.studentName - Student name
 * @param {string} params.subjectName - Subject name
 * @returns {Promise<{strengths: string[], studyTips: string[], focusAreas: string[]}>}
 */
export async function generateCompetencyRecommendations({ competencyScores, studentName, subjectName }) {
  const apiKey = process.env.GEMINI_API_KEY;
  
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in environment variables');
  }

  if (!apiKey.trim()) {
    throw new Error('GEMINI_API_KEY is empty. Please add your Gemini API key to the .env file');
  }

  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    
    // Prepare competency data for analysis
    const competencySummary = competencyScores.map(score => ({
      competencyName: score.competencyName,
      competencyCode: score.competencyCode,
      finalScore: score.finalScore,
      questionsAttempted: score.questionsAttempted,
      questionsCorrect: score.questionsCorrect,
      feedbackType: score.feedbackType,
      accuracy: score.questionsAttempted > 0 ? Math.round((score.questionsCorrect / score.questionsAttempted) * 100) : 0
    }));

    const prompt = `You are an expert educational analyst and learning coach. Analyze the following competency performance data and provide detailed, personalized recommendations for ${studentName || 'the student'}.

**Student Name:** ${studentName || 'Student'}
**Subject:** ${subjectName || 'General'}

**Competency Performance Data:**
${JSON.stringify(competencySummary, null, 2)}

**Your Task:**
Provide comprehensive, detailed personalized competency recommendations in the following JSON format:
{
  "overallAnalysis": [
    "Point 1: Overall performance summary (e.g., 'You demonstrated strong understanding in 2 out of 4 competencies, showing particular strength in problem-solving areas')",
    "Point 2: Key achievement highlight (e.g., 'Your highest score of 66.67% in Competency 4 shows solid foundational knowledge')",
    "Point 3: Growth opportunity (e.g., 'Focusing on Competency 1 and Competency 3 will help you achieve more balanced performance across all skill areas')",
    "Point 4: Encouragement and next steps (e.g., 'With continued practice, you can improve your scores in areas needing support')"
  ],
  "strengths": [
    "Competency name where student is excelling (e.g., 'Competency 4: Problem-Solving')",
    "Another strong competency"
  ],
  "detailedStrengths": [
    {
      "competency": "Competency 4",
      "description": "Detailed explanation of why this is a strength and what it means (e.g., 'You scored 66.67% in Competency 4, demonstrating solid understanding of problem-solving concepts. You correctly answered 2 out of 3 questions, showing good grasp of the fundamental principles.')",
      "score": 66.67
    }
  ],
  "focusAreas": [
    "Competency name that needs attention (e.g., 'Competency 1: Basic Concepts')",
    "Another area for improvement"
  ],
  "detailedFocusAreas": [
    {
      "competency": "Competency 1",
      "description": "Detailed explanation of why this needs focus (e.g., 'Competency 1 shows 0% score with 0 out of 2 questions answered correctly. This indicates a need to review fundamental concepts and build foundational understanding.')",
      "score": 0,
      "improvementTips": [
        "Specific tip 1 for this competency (e.g., 'Start with basic concept review materials and practice foundational problems')",
        "Specific tip 2 (e.g., 'Focus on understanding core principles before attempting advanced questions')",
        "Specific tip 3 (e.g., 'Practice regularly with simpler questions to build confidence')"
      ]
    }
  ],
  "studyTips": [
    "General study tip 1 (e.g., 'Review questions you answered incorrectly to understand the concepts better')",
    "General study tip 2 (e.g., 'Practice regularly with questions of varying difficulty levels')",
    "General study tip 3 (e.g., 'Focus on understanding the underlying principles rather than memorizing')",
    "General study tip 4 (e.g., 'Take advantage of adaptive learning - the system adjusts to your level')"
  ]
}

**Guidelines:**
- Use second person ("you", "your") to address ${studentName || 'the student'} directly
- Be specific: Reference actual competency names, scores, and question counts from the data
- Be encouraging: Highlight achievements and frame improvements positively
- Be actionable: Provide concrete, specific advice that the student can follow
- Overall Analysis: 3-5 bullet points summarizing overall performance, achievements, and opportunities
- Detailed Strengths: For each strong competency (finalScore >= 70 or feedbackType === 'strong'), provide:
  - Competency name
  - Detailed description explaining the achievement
  - Actual score
- Detailed Focus Areas: For each weak competency (finalScore < 70 or feedbackType === 'growth'), provide:
  - Competency name
  - Detailed description explaining why it needs focus
  - Actual score
  - 2-3 specific improvement tips for that competency
- Study Tips: 4-5 general actionable tips relevant to overall performance
- Use actual data: Reference specific scores, question counts, and competency names from the provided data
- Keep descriptions concise but informative (2-3 sentences for detailed descriptions)

**Response Format:**
You MUST respond with ONLY a valid JSON object. No markdown, no code blocks, just the JSON object.`;

    // Try gemini-2.5-flash-lite first, then fallback to other models
    let model;
    let result;
    let response;
    let text;
    
    try {
      model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash-lite' });
      result = await model.generateContent(prompt);
      response = await result.response;
      text = response.text();
    } catch (flashLiteError) {
      if (flashLiteError.message?.includes('not found') || flashLiteError.message?.includes('404')) {
        console.log('gemini-2.5-flash-lite not available, trying gemini-1.5-pro...');
        try {
          model = genAI.getGenerativeModel({ model: 'gemini-1.5-pro' });
          result = await model.generateContent(prompt);
          response = await result.response;
          text = response.text();
        } catch (proError) {
          if (proError.message?.includes('not found') || proError.message?.includes('404')) {
            console.log('gemini-1.5-pro not available, trying gemini-1.5-flash...');
            try {
              model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });
              result = await model.generateContent(prompt);
              response = await result.response;
              text = response.text();
            } catch (flashError) {
              throw new Error('None of the Gemini models are available. Please check your API key and model access.');
            }
          } else {
            throw proError;
          }
        }
      } else {
        throw flashLiteError;
      }
    }

    // Parse the JSON response
    let jsonText = text.trim();
    
    // Remove markdown code blocks if present
    jsonText = jsonText.replace(/```json\n?/g, '').replace(/```\n?/g, '');
    
    // Try to extract JSON object if there's extra text
    const jsonMatch = jsonText.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      jsonText = jsonMatch[0];
    }
    
    const parsed = JSON.parse(jsonText);
    
    // Validate structure
    if (!Array.isArray(parsed.strengths)) {
      throw new Error('Invalid or missing "strengths" array');
    }
    
    if (!Array.isArray(parsed.studyTips) || parsed.studyTips.length === 0) {
      throw new Error('Invalid or missing "studyTips" array');
    }
    
    if (!Array.isArray(parsed.focusAreas)) {
      throw new Error('Invalid or missing "focusAreas" array');
    }
    
    return {
      strengths: parsed.strengths.map(item => item.trim()),
      studyTips: parsed.studyTips.map(item => item.trim()),
      focusAreas: parsed.focusAreas.map(item => item.trim()),
      overallAnalysis: parsed.overallAnalysis ? parsed.overallAnalysis.map(item => item.trim()) : [],
      detailedStrengths: parsed.detailedStrengths || [],
      detailedFocusAreas: parsed.detailedFocusAreas || []
    };
  } catch (error) {
    console.error('Error generating competency recommendations:', error);
    
    // Fallback recommendations based on competency scores
    const strongCompetencies = competencyScores.filter(s => s.feedbackType === 'strong' || s.finalScore >= 70);
    const weakCompetencies = competencyScores.filter(s => s.feedbackType === 'growth' || s.finalScore < 70);
    
    return {
      strengths: strongCompetencies.length > 0 
        ? strongCompetencies.slice(0, 4).map(c => c.competencyName)
        : ['Continue building on your current skills'],
      studyTips: [
        'Review questions you answered incorrectly to understand the concepts better',
        'Practice regularly with questions of varying difficulty levels',
        'Focus on understanding the underlying principles rather than memorizing',
        'Take advantage of adaptive learning - the system adjusts to your level'
      ],
      focusAreas: weakCompetencies.length > 0
        ? weakCompetencies.slice(0, 3).map(c => c.competencyName)
        : ['Continue practicing to maintain and improve your skills']
    };
  }
}

/**
 * Generate personalized feedback for a single competency
 * @param {Object} params - Parameters for generating feedback
 * @param {Object} params.competency - Competency data (name, code, score, etc.)
 * @param {string} params.studentName - Student's name
 * @param {string} params.subjectName - Subject name
 * @returns {Promise<string>} - Personalized feedback text
 */
export async function generateCompetencyFeedback({ competency, studentName, subjectName }) {
  const apiKey = process.env.GEMINI_API_KEY;
  
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in environment variables');
  }

  if (!apiKey.trim()) {
    throw new Error('GEMINI_API_KEY is empty. Please add your Gemini API key to the .env file');
  }

  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    
    const accuracy = competency.questionsAttempted > 0 
      ? Math.round((competency.questionsCorrect / competency.questionsAttempted) * 100) 
      : 0;
    
    const prompt = `You are an educational assessment AI assistant. Generate personalized, encouraging feedback for a student's performance in a specific competency.

**Student Information:**
- Name: ${studentName}
- Subject: ${subjectName}

**Competency Performance:**
- Competency Name: ${competency.competencyName}
- Competency Code: ${competency.competencyCode}
- Final Score: ${competency.finalScore}%
- Questions Attempted: ${competency.questionsAttempted}
- Questions Correct: ${competency.questionsCorrect}
- Accuracy: ${accuracy}%
- Performance Level: ${competency.feedbackType === 'strong' ? 'Strong' : competency.feedbackType === 'neutral' ? 'Developing' : 'Needs Support'}

**Requirements:**
- Generate a concise, personalized feedback message (2-3 sentences maximum)
- Be encouraging and constructive
- If score is low (< 50%), acknowledge the challenge and provide motivation
- If score is moderate (50-70%), recognize progress and suggest next steps
- If score is high (>= 70%), celebrate achievement and encourage continued growth
- Use the student's name naturally in the feedback
- Focus on actionable insights specific to this competency
- Keep the tone positive and supportive

**Response Format:**
Respond with ONLY the feedback text. No markdown, no quotes, no JSON, just the plain feedback message.`;

    // Try gemini-2.5-flash-lite first, then fallback to other models
    let model;
    let result;
    let response;
    let text;
    
    try {
      model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash-lite' });
      result = await model.generateContent(prompt);
      response = await result.response;
      text = response.text();
    } catch (flashLiteError) {
      if (flashLiteError.message?.includes('not found') || flashLiteError.message?.includes('404')) {
        console.log('gemini-2.5-flash-lite not available, trying gemini-1.5-pro...');
        try {
          model = genAI.getGenerativeModel({ model: 'gemini-1.5-pro' });
          result = await model.generateContent(prompt);
          response = await result.response;
          text = response.text();
        } catch (proError) {
          if (proError.message?.includes('not found') || proError.message?.includes('404')) {
            console.log('gemini-1.5-pro not available, trying gemini-1.5-flash...');
            try {
              model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });
              result = await model.generateContent(prompt);
              response = await result.response;
              text = response.text();
            } catch (flashError) {
              throw new Error('None of the Gemini models are available. Please check your API key and model access.');
            }
          } else {
            throw proError;
          }
        }
      } else {
        throw flashLiteError;
      }
    }

    // Clean up the response text
    let feedback = text.trim();
    
    // Remove markdown formatting if present
    feedback = feedback.replace(/```/g, '').replace(/\*\*/g, '').trim();
    
    // Remove quotes if the entire response is wrapped in quotes
    if ((feedback.startsWith('"') && feedback.endsWith('"')) || 
        (feedback.startsWith("'") && feedback.endsWith("'"))) {
      feedback = feedback.slice(1, -1);
    }
    
    return feedback;
  } catch (error) {
    console.error('Error generating competency feedback:', error);
    
    // Fallback feedback based on performance level
    if (competency.feedbackType === 'strong') {
      return `${competency.competencyName} is one of your strong areas! You're demonstrating solid understanding with a ${competency.finalScore}% score. Keep building on this foundation to maintain your excellent performance.`;
    } else if (competency.feedbackType === 'neutral') {
      return `You're making progress in ${competency.competencyName} with a ${competency.finalScore}% score. Continue practicing to strengthen your skills in this area and reach the next level.`;
    } else {
      return `${competency.competencyName} is an area where you can grow. With a ${competency.finalScore}% score, focus on reviewing the concepts and practicing more questions to improve your understanding.`;
    }
  }
}

/**
 * Generate AI-powered "Suggested Focus" recommendations based on all competency comparisons across subjects
 * @param {Object} params - Parameters for generating focus recommendations
 * @param {Array} params.allCompetencies - Array of all competency data across subjects, each with {competencyName, competencyCode, finalScore, subjectName, questionsAttempted, questionsCorrect, feedbackType}
 * @param {string} params.studentName - Student's name
 * @returns {Promise<string>} - Personalized suggested focus text (2-3 sentences)
 */
export async function generateCompetencyFocusRecommendations({ allCompetencies, studentName }) {
  const apiKey = process.env.GEMINI_API_KEY;
  
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in environment variables');
  }

  if (!apiKey.trim()) {
    throw new Error('GEMINI_API_KEY is empty. Please add your Gemini API key to the .env file');
  }

  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    
    // Group competencies by subject and prepare summary
    const competenciesBySubject = {};
    allCompetencies.forEach(comp => {
      const subject = comp.subjectName || 'General';
      if (!competenciesBySubject[subject]) {
        competenciesBySubject[subject] = [];
      }
      competenciesBySubject[subject].push({
        competencyName: comp.competencyName,
        competencyCode: comp.competencyCode,
        finalScore: comp.finalScore || comp.score || 0,
        questionsAttempted: comp.questionsAttempted || 0,
        questionsCorrect: comp.questionsCorrect || 0,
        feedbackType: comp.feedbackType || 'neutral'
      });
    });

    // Find lowest scoring competencies (focus areas)
    const sortedByScore = [...allCompetencies].sort((a, b) => {
      const scoreA = a.finalScore || a.score || 0;
      const scoreB = b.finalScore || b.score || 0;
      return scoreA - scoreB;
    });

    const topFocusAreas = sortedByScore.slice(0, 3).filter(c => (c.finalScore || c.score || 0) < 70);
    
    // Prepare competency summary for AI
    const competencySummary = allCompetencies.map(comp => ({
      competencyName: comp.competencyName,
      competencyCode: comp.competencyCode,
      subjectName: comp.subjectName || 'General',
      finalScore: comp.finalScore || comp.score || 0,
      questionsAttempted: comp.questionsAttempted || 0,
      questionsCorrect: comp.questionsCorrect || 0,
      feedbackType: comp.feedbackType || 'neutral'
    }));

    const prompt = `You are an expert educational coach. Analyze the following competency performance data across all subjects and generate a concise, personalized "Suggested Focus" recommendation for ${studentName || 'the student'}.

**Student Name:** ${studentName || 'Student'}

**Competency Performance Data (across all subjects):**
${JSON.stringify(competencySummary, null, 2)}

**Your Task:**
Generate a concise "Suggested Focus" recommendation (2-3 sentences, approximately 50-80 words) that:
1. Identifies the top 1-2 competencies that need the most attention (lowest scores)
2. Mentions the subject(s) where these competencies appear
3. Provides a specific, actionable recommendation
4. Uses encouraging, supportive language
5. Uses second person ("you", "your") to address the student directly

**Guidelines:**
- Be specific: Reference actual competency names and subjects from the data
- Be actionable: Suggest concrete steps (e.g., "spending 10 minutes daily on targeted exercises")
- Be encouraging: Frame improvements positively
- Keep it concise: 2-3 sentences maximum
- Focus on the lowest-scoring competencies that would benefit most from practice

**Response Format:**
Respond with ONLY the suggested focus text. No markdown, no quotes, no JSON, just the plain text recommendation (2-3 sentences).`;

    // Try gemini-2.5-flash-lite first, then fallback to other models
    let model;
    let result;
    let response;
    let text;
    
    try {
      model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash-lite' });
      result = await model.generateContent(prompt);
      response = await result.response;
      text = response.text();
    } catch (flashLiteError) {
      if (flashLiteError.message?.includes('not found') || flashLiteError.message?.includes('404')) {
        console.log('gemini-2.5-flash-lite not available, trying gemini-1.5-pro...');
        try {
          model = genAI.getGenerativeModel({ model: 'gemini-1.5-pro' });
          result = await model.generateContent(prompt);
          response = await result.response;
          text = response.text();
        } catch (proError) {
          if (proError.message?.includes('not found') || proError.message?.includes('404')) {
            console.log('gemini-1.5-pro not available, trying gemini-1.5-flash...');
            try {
              model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });
              result = await model.generateContent(prompt);
              response = await result.response;
              text = response.text();
            } catch (flashError) {
              throw new Error('None of the Gemini models are available. Please check your API key and model access.');
            }
          } else {
            throw proError;
          }
        }
      } else {
        throw flashLiteError;
      }
    }

    // Clean up the response text
    let focusText = text.trim();
    
    // Remove markdown formatting if present
    focusText = focusText.replace(/```/g, '').replace(/\*\*/g, '').trim();
    
    // Remove quotes if the entire response is wrapped in quotes
    if ((focusText.startsWith('"') && focusText.endsWith('"')) || 
        (focusText.startsWith("'") && focusText.endsWith("'"))) {
      focusText = focusText.slice(1, -1);
    }
    
    return focusText;
  } catch (error) {
    console.error('Error generating competency focus recommendations:', error);
    
    // Fallback recommendation based on lowest-scoring competencies
    const sorted = [...allCompetencies].sort((a, b) => {
      const scoreA = a.finalScore || a.score || 0;
      const scoreB = b.finalScore || b.score || 0;
      return scoreA - scoreB;
    });
    
    if (sorted.length > 0) {
      const topFocus = sorted[0];
      const secondFocus = sorted.length > 1 ? sorted[1] : null;
      
      let fallbackText = `Focus on ${topFocus.competencyName || 'key competencies'}`;
      if (topFocus.subjectName) {
        fallbackText += ` in ${topFocus.subjectName}`;
      }
      if (secondFocus && secondFocus.subjectName !== topFocus.subjectName) {
        fallbackText += ` and ${secondFocus.competencyName} in ${secondFocus.subjectName}`;
      } else if (secondFocus) {
        fallbackText += ` and ${secondFocus.competencyName}`;
      }
      fallbackText += ` in your next practice. Spending 10 minutes daily on targeted exercises can make a visible difference by your next assessment.`;
      
      return fallbackText;
    }
    
    return 'Continue practicing to maintain and improve your skills across all competencies.';
  }
}

/**
 * Generate a short (10-15 words) interpretation for one competency for the overview table.
 * Strictly about the given competency (code + name). Stored to avoid re-calling on refresh.
 * @param {Object} params
 * @param {string} params.competencyCode - Competency code (e.g. CCSS.ELA.CCR.R.2)
 * @param {string} params.competencyName - Competency name
 * @param {number} params.finalScore - Score 0-100
 * @returns {Promise<string>} - Exactly 10-15 words, no quotes/markdown
 */
export async function generateCompetencyInterpretation({ competencyCode, competencyName, finalScore }) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey?.trim()) {
    return getFallbackInterpretation(competencyName, finalScore);
  }

  const band = finalScore >= 90 ? 'stronger_positive' : finalScore >= 75 ? 'strong_positive' : finalScore >= 50 ? 'neutral' : 'improvement';
  const bandInstruction = {
    stronger_positive: 'Give a stronger positive, celebratory interpretation.',
    strong_positive: 'Give a strong positive interpretation.',
    neutral: 'Give a brief neutral interpretation (neither praise nor criticism).',
    improvement: 'Give a brief, constructive improvement-focused interpretation.'
  }[band];

  const prompt = `You are an assessment feedback assistant. Write ONE short interpretation for this competency ONLY.

Competency code: ${competencyCode}
Competency name: ${competencyName}
Score: ${finalScore}%

Rules:
- Your response must be STRICTLY about this competency (${competencyCode} – ${competencyName}). Do not mention other topics.
- Tone: ${bandInstruction}
- Output EXACTLY 10 to 15 words. No more, no less. No quotes, no markdown, no bullet points.
- Reply with only the interpretation text, nothing else.`;

  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    let model;
    let result;
    let response;
    let text;
    try {
      model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash-lite' });
      result = await model.generateContent(prompt);
      response = await result.response;
      text = response.text();
    } catch (e) {
      if (e.message?.includes('not found') || e.message?.includes('404')) {
        try {
          model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });
          result = await model.generateContent(prompt);
          response = await result.response;
          text = response.text();
        } catch (e2) {
          return getFallbackInterpretation(competencyName, finalScore);
        }
      } else {
        throw e;
      }
    }

    let interpretation = (text || '').trim();
    interpretation = interpretation.replace(/^["']|["']$/g, '').replace(/```/g, '').trim();
    const wordCount = interpretation.split(/\s+/).filter(Boolean).length;
    if (wordCount >= 8 && wordCount <= 20) return interpretation;
    return getFallbackInterpretation(competencyName, finalScore);
  } catch (err) {
    console.error('Error generating competency interpretation:', err);
    return getFallbackInterpretation(competencyName, finalScore);
  }
}

function getFallbackInterpretation(competencyName, finalScore) {
  if (finalScore >= 90) return `Strong mastery of ${competencyName}.`;
  if (finalScore >= 75) return `Solid performance in ${competencyName}.`;
  if (finalScore >= 50) return `Developing in ${competencyName}.`;
  return `Focus on improving ${competencyName}.`;
}

/**
 * Generate an ACTIONABLE and SUGGESTIVE interpretation for admin/school reports.
 * For use in Competency Overview table: school/grade/overall context, suggest next steps.
 * @param {Object} params
 * @param {string} params.competencyCode - e.g. CCSS.ELA.CCR.L
 * @param {string} params.competencyName - e.g. Language (CCR Anchor Standards)
 * @param {number} params.scorePct - Aggregated score 0-100 for this competency in the report context
 * @param {Object} [params.context] - Report context for wording
 * @param {string[]} [params.context.schoolNames] - e.g. ['School A', 'School B'] or []
 * @param {string} [params.context.gradeName] - e.g. Grade 5
 * @param {string} [params.context.subjectName] - e.g. ELA
 * @returns {Promise<string>} - 1-2 sentences: actionable recommendation or suggestion
 */
// Generate AI analysis for overall performance
export async function generateOverallPerformanceAnalysis({ schools }) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !schools || schools.length === 0) return null;

  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    
    // Calculate detailed statistics
    const schoolData = schools.map(s => ({
      name: s.schoolName,
      averageScore: s.averageRITScore,
      studentCount: s.studentCount,
      assessmentCount: s.assessmentCount,
      minScore: s.minScore,
      maxScore: s.maxScore,
      scoreRange: s.maxScore - s.minScore
    }));

    const topSchool = schoolData.reduce((a, b) => a.averageScore > b.averageScore ? a : b);
    const bottomSchool = schoolData.reduce((a, b) => a.averageScore < b.averageScore ? a : b);
    const avgScore = (schoolData.reduce((sum, s) => sum + s.averageScore, 0) / schoolData.length).toFixed(1);
    const performanceGap = (topSchool.averageScore - bottomSchool.averageScore).toFixed(1);
    const totalStudents = schoolData.reduce((sum, s) => sum + s.studentCount, 0);
    const totalAssessments = schoolData.reduce((sum, s) => sum + s.assessmentCount, 0);
    const avgAssessmentsPerStudent = (totalAssessments / totalStudents).toFixed(1);

    const prompt = `You are an expert educational analyst. Analyze the following ACTUAL overall performance data for ${schools.length} schools.

**CRITICAL: Use ONLY the actual numbers provided. Reference specific school names and exact scores.**

**School Performance Data:**
${schoolData.map(s => `- ${s.name}: 
  * Average Growth Metric Score: ${s.averageScore}
  * Total Students: ${s.studentCount}
  * Total Assessments: ${s.assessmentCount}
  * Score Range: ${s.minScore} - ${s.maxScore} (Range: ${s.scoreRange} points)`).join('\n\n')}

**Calculated Statistics:**
- Top Performing School: ${topSchool.name} with ${topSchool.averageScore} growth metric points
- Lowest Performing School: ${bottomSchool.name} with ${bottomSchool.averageScore} growth metric points
- Performance Gap: ${performanceGap} points difference
- Average Score Across All Schools: ${avgScore} growth metric points
- Total Students: ${totalStudents}
- Total Assessments: ${totalAssessments}
- Average Assessments per Student: ${avgAssessmentsPerStudent}

**Your Analysis Must:**
1. Compare schools using ACTUAL numbers (mention specific school names and their exact scores)
2. Calculate and mention the performance gap between top and bottom schools
3. Reference the average score and how each school compares to it
4. Analyze score ranges and what they indicate about consistency
5. Be specific about the differences in points

Return ONLY a JSON object with:
{
  "analysis": "3-4 sentence detailed analysis. MUST include specific school names, exact scores, and the ${performanceGap}-point gap. Example: '${topSchool.name} leads with an average growth metric score of ${topSchool.averageScore}, ${(topSchool.averageScore - parseFloat(avgScore)).toFixed(1)} points above the overall average of ${avgScore}. ${bottomSchool.name} shows the lowest performance at ${bottomSchool.averageScore} growth metric points, ${(parseFloat(avgScore) - bottomSchool.averageScore).toFixed(1)} points below average. This creates a ${performanceGap}-point performance gap between the highest and lowest performing schools.'",
  "keyInsight": "One specific, data-driven insight with actual numbers. Example: 'The ${performanceGap}-point performance gap between ${topSchool.name} and ${bottomSchool.name} represents a ${((performanceGap / parseFloat(avgScore)) * 100).toFixed(1)}% difference relative to the average score of ${avgScore}.'"
}`;

    let model;
    let result;
    let response;
    let text;
    
    try {
      model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash-lite' });
      result = await model.generateContent(prompt);
      response = await result.response;
      text = response.text();
    } catch (e) {
      if (e.message?.includes('not found') || e.message?.includes('404')) {
        try {
          model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });
          result = await model.generateContent(prompt);
          response = await result.response;
          text = response.text();
        } catch (e2) {
          throw e2;
        }
      } else {
        throw e;
      }
    }

    const jsonText = text.trim().replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
    return JSON.parse(jsonText);
  } catch (err) {
    console.error('Error generating overall performance analysis:', err);
    const topSchool = schools.reduce((a, b) => a.averageRITScore > b.averageRITScore ? a : b);
    const bottomSchool = schools.reduce((a, b) => a.averageRITScore < b.averageRITScore ? a : b);
    const avgScore = (schools.reduce((sum, s) => sum + s.averageRITScore, 0) / schools.length).toFixed(1);
    const performanceGap = (topSchool.averageRITScore - bottomSchool.averageRITScore).toFixed(1);
    const gapPercent = ((performanceGap / parseFloat(avgScore)) * 100).toFixed(1);
    
    return {
      analysis: `${topSchool.schoolName} leads with an average growth metric score of ${topSchool.averageRITScore}, ${(topSchool.averageRITScore - parseFloat(avgScore)).toFixed(1)} points above the overall average of ${avgScore}. ${bottomSchool.schoolName} shows the lowest performance at ${bottomSchool.averageRITScore} growth metric points, ${(parseFloat(avgScore) - bottomSchool.averageRITScore).toFixed(1)} points below average. This creates a ${performanceGap}-point performance gap between the highest and lowest performing schools.`,
      keyInsight: `The ${performanceGap}-point performance gap between ${topSchool.schoolName} and ${bottomSchool.schoolName} represents a ${gapPercent}% difference relative to the average score of ${avgScore}.`
    };
  }
}

// Generate AI analysis for growth metrics
export async function generateGrowthMetricsAnalysis({ growthMetrics }) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !growthMetrics || growthMetrics.length === 0) return null;

  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    const validGrowth = growthMetrics.filter(g => g.growth !== null && g.boyAvg !== null && g.eoyAvg !== null);
    
    if (validGrowth.length === 0) return null;

    // Calculate detailed statistics
    const growthData = validGrowth.map(g => {
      const growthPercent = g.boyAvg ? ((g.growth / g.boyAvg) * 100) : 0;
      const eoyPercentChange = g.boyAvg ? (((g.eoyAvg - g.boyAvg) / g.boyAvg) * 100) : 0;
      return {
        name: g.schoolName,
        boyAvg: g.boyAvg,
        eoyAvg: g.eoyAvg,
        growth: g.growth,
        growthPercent: growthPercent.toFixed(1),
        eoyPercentChange: eoyPercentChange.toFixed(1),
        isPositive: g.growth > 0,
        isNegative: g.growth < 0,
        isNeutral: g.growth === 0
      };
    });

    // Calculate comparative statistics
    const bestGrowth = growthData.reduce((a, b) => parseFloat(a.growthPercent) > parseFloat(b.growthPercent) ? a : b);
    const worstGrowth = growthData.reduce((a, b) => parseFloat(a.growthPercent) < parseFloat(b.growthPercent) ? a : b);
    const avgGrowth = (growthData.reduce((sum, g) => sum + g.growth, 0) / growthData.length).toFixed(1);
    const avgGrowthPercent = (growthData.reduce((sum, g) => sum + parseFloat(g.growthPercent), 0) / growthData.length).toFixed(1);
    const positiveGrowthCount = growthData.filter(g => g.isPositive).length;
    const negativeGrowthCount = growthData.filter(g => g.isNegative).length;
    const growthGap = (bestGrowth.growth - worstGrowth.growth).toFixed(1);

    const prompt = `You are an expert educational analyst. Analyze the following ACTUAL growth metrics data (Beginning of Year to End of Year) for ${growthData.length} schools. 

**CRITICAL: Use ONLY the actual numbers provided. Reference specific school names and exact values.**

**Growth Metrics Data (BOY to EOY):**
${growthData.map(g => `- ${g.name}: 
  * Beginning of Year (BOY): ${g.boyAvg} growth metric points
  * End of Year (EOY): ${g.eoyAvg} growth metric points
  * Absolute Growth: ${g.growth >= 0 ? '+' : ''}${g.growth} growth metric points
  * Growth Percentage: ${g.growthPercent}% (relative to BOY baseline)
  * EOY Change: ${g.eoyPercentChange}% increase from BOY`).join('\n\n')}

**Calculated Statistics:**
- Average Growth Across All Schools: ${avgGrowth} growth metric points (${avgGrowthPercent}% average)
- Best Performing School: ${bestGrowth.name} with ${bestGrowth.growth >= 0 ? '+' : ''}${bestGrowth.growth} points (${bestGrowth.growthPercent}% growth)
- Lowest Growth School: ${worstGrowth.name} with ${worstGrowth.growth >= 0 ? '+' : ''}${worstGrowth.growth} points (${worstGrowth.growthPercent}% growth)
- Growth Gap: ${growthGap} points difference between best and worst
- Schools with Positive Growth: ${positiveGrowthCount} out of ${growthData.length}
- Schools with Negative Growth: ${negativeGrowthCount} out of ${growthData.length}

**Your Analysis Must:**
1. Compare schools using ACTUAL numbers (mention specific school names and their exact growth values)
2. Identify which school shows the strongest/weakest growth and by how many points/percentages
3. Calculate and mention the growth gap between schools
4. Analyze growth patterns (e.g., "School A improved by X points while School B declined by Y points")
5. Reference the percentage changes and absolute point changes
6. Be specific about BOY vs EOY comparisons

Return ONLY a JSON object with:
{
  "analysis": "3-4 sentence detailed analysis comparing growth patterns. MUST include specific school names, exact growth values (points and percentages), and comparisons. Example: '${bestGrowth.name} demonstrates the strongest growth, improving from ${bestGrowth.boyAvg} to ${bestGrowth.eoyAvg} growth metric points, representing a ${bestGrowth.growthPercent}% increase. In contrast, ${worstGrowth.name} shows ${worstGrowth.growth >= 0 ? 'minimal' : 'negative'} growth of ${worstGrowth.growth >= 0 ? '+' : ''}${worstGrowth.growth} points (${worstGrowth.growthPercent}%), creating a ${growthGap}-point performance gap.'",
  "keyInsight": "One specific, data-driven insight. MUST include actual numbers. Example: 'The ${growthGap}-point growth gap between ${bestGrowth.name} and ${worstGrowth.name} indicates significant variability in instructional effectiveness across schools.'"
}`;

    let model;
    let result;
    let response;
    let text;
    
    try {
      model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash-lite' });
      result = await model.generateContent(prompt);
      response = await result.response;
      text = response.text();
    } catch (e) {
      if (e.message?.includes('not found') || e.message?.includes('404')) {
        try {
          model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });
          result = await model.generateContent(prompt);
          response = await result.response;
          text = response.text();
        } catch (e2) {
          throw e2;
        }
      } else {
        throw e;
      }
    }

    const jsonText = text.trim().replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
    const parsed = JSON.parse(jsonText);
    return parsed;
  } catch (err) {
    console.error('Error generating growth metrics analysis:', err);
    // Enhanced fallback with detailed calculations
    const validGrowth = growthMetrics.filter(g => g.growth !== null && g.boyAvg !== null && g.eoyAvg !== null);
    if (validGrowth.length === 0) return null;
    
    const bestGrowth = validGrowth.reduce((a, b) => (a.growth || 0) > (b.growth || 0) ? a : b);
    const worstGrowth = validGrowth.reduce((a, b) => (a.growth || 0) < (b.growth || 0) ? a : b);
    const avgGrowth = (validGrowth.reduce((sum, g) => sum + (g.growth || 0), 0) / validGrowth.length).toFixed(1);
    const bestGrowthPercent = bestGrowth.boyAvg ? ((bestGrowth.growth / bestGrowth.boyAvg) * 100).toFixed(1) : '0';
    const worstGrowthPercent = worstGrowth.boyAvg ? ((worstGrowth.growth / worstGrowth.boyAvg) * 100).toFixed(1) : '0';
    const growthGap = (bestGrowth.growth - worstGrowth.growth).toFixed(1);
    
    return {
      analysis: `${bestGrowth.schoolName} demonstrates the strongest growth, improving from ${bestGrowth.boyAvg} to ${bestGrowth.eoyAvg} growth metric points, representing a ${bestGrowthPercent}% increase (${bestGrowth.growth >= 0 ? '+' : ''}${bestGrowth.growth} points). In contrast, ${worstGrowth.schoolName} shows ${worstGrowth.growth >= 0 ? 'minimal' : 'negative'} growth of ${worstGrowth.growth >= 0 ? '+' : ''}${worstGrowth.growth} points (${worstGrowthPercent}%), creating a ${growthGap}-point performance gap. The average growth across all schools is ${avgGrowth} growth metric points.`,
      keyInsight: `The ${growthGap}-point growth gap between ${bestGrowth.schoolName} (${bestGrowth.growth >= 0 ? '+' : ''}${bestGrowth.growth} points) and ${worstGrowth.schoolName} (${worstGrowth.growth >= 0 ? '+' : ''}${worstGrowth.growth} points) indicates significant variability in student progress across schools.`
    };
  }
}

// Generate AI analysis for DOK levels
export async function generateDOKAnalysis({ dokLevels }) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !dokLevels || dokLevels.length === 0) return null;

  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    const dokData = dokLevels.map(d => {
      const dok1 = d.dokLevels.find(dl => dl.dokLevel === 1)?.pct || 0;
      const dok2 = d.dokLevels.find(dl => dl.dokLevel === 2)?.pct || 0;
      const dok3 = d.dokLevels.find(dl => dl.dokLevel === 3)?.pct || 0;
      const dok4 = d.dokLevels.find(dl => dl.dokLevel === 4)?.pct || 0;
      const avgDOK = ((dok1 + dok2 + dok3 + dok4) / 4).toFixed(1);
      const highDOK = ((dok3 + dok4) / 2).toFixed(1);
      return {
        name: d.schoolName,
        dok1,
        dok2,
        dok3,
        dok4,
        avgDOK,
        highDOK
      };
    });

    // Calculate comparative statistics
    const bestDOK3 = dokData.reduce((a, b) => a.dok3 > b.dok3 ? a : b);
    const worstDOK3 = dokData.reduce((a, b) => a.dok3 < b.dok3 ? a : b);
    const bestDOK4 = dokData.reduce((a, b) => a.dok4 > b.dok4 ? a : b);
    const worstDOK4 = dokData.reduce((a, b) => a.dok4 < b.dok4 ? a : b);
    const avgDOK3 = (dokData.reduce((sum, d) => sum + d.dok3, 0) / dokData.length).toFixed(1);
    const avgDOK4 = (dokData.reduce((sum, d) => sum + d.dok4, 0) / dokData.length).toFixed(1);
    const avgHighDOK = (dokData.reduce((sum, d) => sum + parseFloat(d.highDOK), 0) / dokData.length).toFixed(1);
    const dok3Gap = (bestDOK3.dok3 - worstDOK3.dok3).toFixed(1);
    const dok4Gap = (bestDOK4.dok4 - worstDOK4.dok4).toFixed(1);

    const prompt = `You are an expert educational analyst. Analyze the following ACTUAL DOK (Depth of Knowledge) level performance data for ${dokData.length} schools.

**CRITICAL: Use ONLY the actual percentages provided. Reference specific school names and exact values.**

**DOK Level Performance (% Correct Answers):**
${dokData.map(d => `- ${d.name}: 
  * DOK Level 1 (Recall): ${d.dok1}%
  * DOK Level 2 (Skills/Concepts): ${d.dok2}%
  * DOK Level 3 (Strategic Thinking): ${d.dok3}%
  * DOK Level 4 (Extended Thinking): ${d.dok4}%
  * Average DOK Performance: ${d.avgDOK}%
  * Higher-Order Thinking (DOK 3-4 Average): ${d.highDOK}%`).join('\n\n')}

**Calculated Statistics:**
- Average DOK Level 3 Performance: ${avgDOK3}% across all schools
- Average DOK Level 4 Performance: ${avgDOK4}% across all schools
- Average Higher-Order Thinking (DOK 3-4): ${avgHighDOK}%
- Best DOK Level 3: ${bestDOK3.name} with ${bestDOK3.dok3}%
- Worst DOK Level 3: ${worstDOK3.name} with ${worstDOK3.dok3}%
- Best DOK Level 4: ${bestDOK4.name} with ${bestDOK4.dok4}%
- Worst DOK Level 4: ${worstDOK4.name} with ${worstDOK4.dok4}%
- DOK Level 3 Gap: ${dok3Gap} percentage points
- DOK Level 4 Gap: ${dok4Gap} percentage points

**Your Analysis Must:**
1. Compare schools using ACTUAL percentages (mention specific school names and exact values)
2. Identify which school performs best/worst at higher-order thinking (DOK 3-4) and by how many percentage points
3. Analyze the gap between schools at DOK 3 and DOK 4 levels
4. Compare lower-order (DOK 1-2) vs higher-order (DOK 3-4) thinking performance
5. Reference specific percentages and gaps

Return ONLY a JSON object with:
{
  "analysis": "3-4 sentence detailed analysis. MUST include specific school names, exact percentages, and gaps. Example: '${bestDOK3.name} demonstrates the strongest performance in strategic thinking (DOK Level 3) at ${bestDOK3.dok3}%, ${(bestDOK3.dok3 - parseFloat(avgDOK3)).toFixed(1)} percentage points above the average of ${avgDOK3}%. In contrast, ${worstDOK3.name} shows ${worstDOK3.dok3}% at DOK Level 3, creating a ${dok3Gap}-point gap. Higher-order thinking skills (DOK 3-4) average ${avgHighDOK}% across all schools, indicating ${parseFloat(avgHighDOK) >= 50 ? 'strong' : 'room for improvement in'} critical thinking and problem-solving capabilities.'",
  "keyInsight": "One specific, data-driven insight with actual percentages. Example: 'The ${dok4Gap}-point gap in DOK Level 4 performance between ${bestDOK4.name} (${bestDOK4.dok4}%) and ${worstDOK4.name} (${worstDOK4.dok4}%) highlights significant differences in extended thinking capabilities across schools.'"
}`;

    let model;
    let result;
    let response;
    let text;
    
    try {
      model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash-lite' });
      result = await model.generateContent(prompt);
      response = await result.response;
      text = response.text();
    } catch (e) {
      if (e.message?.includes('not found') || e.message?.includes('404')) {
        try {
          model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });
          result = await model.generateContent(prompt);
          response = await result.response;
          text = response.text();
        } catch (e2) {
          throw e2;
        }
      } else {
        throw e;
      }
    }

    const jsonText = text.trim().replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
    return JSON.parse(jsonText);
  } catch (err) {
    console.error('Error generating DOK analysis:', err);
    const dokData = dokLevels.map(d => {
      const dok3 = d.dokLevels.find(dl => dl.dokLevel === 3)?.pct || 0;
      const dok4 = d.dokLevels.find(dl => dl.dokLevel === 4)?.pct || 0;
      return { name: d.schoolName, dok3, dok4, highDOK: (dok3 + dok4) / 2 };
    });
    const bestDOK3 = dokData.reduce((a, b) => a.dok3 > b.dok3 ? a : b);
    const worstDOK3 = dokData.reduce((a, b) => a.dok3 < b.dok3 ? a : b);
    const avgHighDOK = (dokData.reduce((sum, d) => sum + d.highDOK, 0) / dokData.length).toFixed(1);
    const dok3Gap = (bestDOK3.dok3 - worstDOK3.dok3).toFixed(1);
    
    return {
      analysis: `${bestDOK3.name} demonstrates the strongest performance in strategic thinking (DOK Level 3) at ${bestDOK3.dok3}%, while ${worstDOK3.name} shows ${worstDOK3.dok3}% at DOK Level 3, creating a ${dok3Gap}-point gap. Higher-order thinking skills (DOK 3-4) average ${avgHighDOK}% across all schools, indicating ${parseFloat(avgHighDOK) >= 50 ? 'strong' : 'room for improvement in'} critical thinking and problem-solving capabilities.`,
      keyInsight: `The ${dok3Gap}-point gap in DOK Level 3 performance between ${bestDOK3.name} and ${worstDOK3.name} highlights significant differences in strategic thinking capabilities across schools.`
    };
  }
}

// Generate AI analysis for a single school's DOK performance
export async function generateSingleSchoolDOKAnalysis({ schoolName, dokLevels, totalQuestions, totalCorrect, overallPercentage }) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !dokLevels || dokLevels.length === 0) return null;

  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    
    const dok1 = dokLevels.find(d => d.dokLevel === 1)?.pct || 0;
    const dok2 = dokLevels.find(d => d.dokLevel === 2)?.pct || 0;
    const dok3 = dokLevels.find(d => d.dokLevel === 3)?.pct || 0;
    const dok4 = dokLevels.find(d => d.dokLevel === 4)?.pct || 0;
    
    const dok1Data = dokLevels.find(d => d.dokLevel === 1) || { total: 0, correct: 0 };
    const dok2Data = dokLevels.find(d => d.dokLevel === 2) || { total: 0, correct: 0 };
    const dok3Data = dokLevels.find(d => d.dokLevel === 3) || { total: 0, correct: 0 };
    const dok4Data = dokLevels.find(d => d.dokLevel === 4) || { total: 0, correct: 0 };
    
    const lowerOrderAvg = ((dok1 + dok2) / 2).toFixed(1);
    const higherOrderAvg = ((dok3 + dok4) / 2).toFixed(1);
    const dokGap = (Math.max(dok1, dok2, dok3, dok4) - Math.min(dok1, dok2, dok3, dok4)).toFixed(1);
    const higherOrderGap = dok4 > 0 ? (dok3 - dok4).toFixed(1) : 'N/A';

    const prompt = `You are an expert educational analyst. Analyze the following ACTUAL DOK (Depth of Knowledge) level performance data for ${schoolName || 'this school'}.

**CRITICAL: Use ONLY the actual percentages and numbers provided. Reference exact values.**

**DOK Level Performance (% Correct Answers):**
- DOK Level 1 (Recall and Reproduction): ${dok1}% (${dok1Data.correct}/${dok1Data.total} questions)
- DOK Level 2 (Skills and Concepts): ${dok2}% (${dok2Data.correct}/${dok2Data.total} questions)
- DOK Level 3 (Strategic Thinking): ${dok3}% (${dok3Data.correct}/${dok3Data.total} questions)
- DOK Level 4 (Extended Thinking): ${dok4}% (${dok4Data.correct}/${dok4Data.total} questions)

**Overall Performance:**
- Overall Accuracy: ${overallPercentage}%
- Total Questions: ${totalQuestions}
- Total Correct: ${totalCorrect}

**Calculated Metrics:**
- Lower-Order Thinking (DOK 1-2 Average): ${lowerOrderAvg}%
- Higher-Order Thinking (DOK 3-4 Average): ${higherOrderAvg}%
- Performance Gap (Highest - Lowest DOK): ${dokGap} percentage points
- Higher-Order Gap (DOK 3 - DOK 4): ${higherOrderGap} percentage points

**Your Analysis Must:**
1. Analyze the school's performance at each DOK level using ACTUAL percentages
2. Compare lower-order thinking (DOK 1-2) vs higher-order thinking (DOK 3-4) performance
3. Identify strengths and areas for improvement with specific percentages
4. Discuss the ${dokGap}-point gap between the highest and lowest DOK levels
5. Provide actionable recommendations based on the actual data
6. Reference specific DOK levels and their exact percentages

Return ONLY a JSON object with:
{
  "analysis": "4-5 sentence detailed analysis. MUST include specific DOK level percentages, the ${lowerOrderAvg}% vs ${higherOrderAvg}% comparison between lower and higher-order thinking, and the ${dokGap}-point performance gap. Example: '${schoolName || 'This school'} demonstrates ${dok3 >= 70 ? 'strong' : dok3 >= 50 ? 'moderate' : 'weak'} performance in strategic thinking (DOK Level 3) at ${dok3}%, while showing ${dok4 >= 50 ? 'solid' : 'limited'} extended thinking capabilities (DOK Level 4) at ${dok4}%. Lower-order thinking skills (DOK 1-2) average ${lowerOrderAvg}%, ${parseFloat(lowerOrderAvg) > parseFloat(higherOrderAvg) ? 'exceeding' : 'below'} higher-order thinking (DOK 3-4) at ${higherOrderAvg}%. The ${dokGap}-point gap between the highest and lowest DOK levels indicates ${parseFloat(dokGap) > 30 ? 'significant variability' : 'relatively consistent'} performance across cognitive complexity levels.'",
  "keyInsight": "One specific, data-driven insight with actual percentages. Example: 'The school's higher-order thinking performance (${higherOrderAvg}%) ${parseFloat(higherOrderAvg) >= 60 ? 'exceeds' : parseFloat(higherOrderAvg) >= 40 ? 'approaches' : 'falls below'} the lower-order thinking average (${lowerOrderAvg}%), ${parseFloat(higherOrderAvg) >= 60 ? 'demonstrating strong critical thinking capabilities' : 'suggesting a need for enhanced problem-solving instruction'}. The ${dok3}% performance at DOK Level 3 ${dok3 >= 70 ? 'indicates' : dok3 >= 50 ? 'suggests' : 'reveals challenges in'} strategic thinking skills.'",
  "recommendations": "2-3 actionable recommendations based on the data. Example: 'Focus on enhancing DOK Level ${dok4 < dok3 ? '4' : dok3 < dok2 ? '3' : '2'} instruction, as performance at ${dok4 < dok3 ? dok4 : dok3 < dok2 ? dok3 : dok2}% is below the school average. Implement project-based learning activities to strengthen higher-order thinking skills, particularly in extended thinking (DOK Level 4) where current performance is ${dok4}%.'"
}`;

    let model;
    let result;
    let response;
    let text;
    
    try {
      model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash-lite' });
      result = await model.generateContent(prompt);
      response = await result.response;
      text = response.text();
    } catch (e) {
      if (e.message?.includes('not found') || e.message?.includes('404')) {
        try {
          model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });
          result = await model.generateContent(prompt);
          response = await result.response;
          text = response.text();
        } catch (e2) {
          throw e2;
        }
      } else {
        throw e;
      }
    }

    const jsonText = text.trim().replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
    return JSON.parse(jsonText);
  } catch (err) {
    console.error('Error generating single school DOK analysis:', err);
    const dok1 = dokLevels.find(d => d.dokLevel === 1)?.pct || 0;
    const dok2 = dokLevels.find(d => d.dokLevel === 2)?.pct || 0;
    const dok3 = dokLevels.find(d => d.dokLevel === 3)?.pct || 0;
    const dok4 = dokLevels.find(d => d.dokLevel === 4)?.pct || 0;
    const lowerOrderAvg = ((dok1 + dok2) / 2).toFixed(1);
    const higherOrderAvg = ((dok3 + dok4) / 2).toFixed(1);
    
    return {
      analysis: `${schoolName || 'This school'} shows ${dok3 >= 70 ? 'strong' : dok3 >= 50 ? 'moderate' : 'weak'} performance in strategic thinking (DOK Level 3) at ${dok3}%, with extended thinking (DOK Level 4) at ${dok4}%. Lower-order thinking (DOK 1-2) averages ${lowerOrderAvg}%, while higher-order thinking (DOK 3-4) averages ${higherOrderAvg}%. Overall accuracy is ${overallPercentage}% across ${totalQuestions} questions.`,
      keyInsight: `The school's higher-order thinking performance (${higherOrderAvg}%) ${parseFloat(higherOrderAvg) >= 60 ? 'demonstrates strong critical thinking' : 'indicates areas for improvement in problem-solving skills'}.`,
      recommendations: `Focus on enhancing DOK Level ${dok4 < dok3 ? '4' : dok3 < dok2 ? '3' : '2'} instruction and implement project-based learning to strengthen higher-order thinking skills.`
    };
  }
}

// Generate AI analysis for Lexile levels
export async function generateLexileAnalysis({ lexileData }) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !lexileData || lexileData.length === 0) return null;

  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    const validLexile = lexileData.filter(l => l.median !== null && l.median !== undefined);
    if (validLexile.length === 0) return null;

    const lexileInfo = validLexile.map(l => ({
      name: l.schoolName,
      median: l.median,
      p25: l.p25,
      p75: l.p75,
      min: l.min,
      max: l.max,
      range: l.max - l.min,
      iqr: (l.p75 - l.p25),
      studentCount: l.studentCount
    }));

    // Calculate comparative statistics
    const topLexile = lexileInfo.reduce((a, b) => a.median > b.median ? a : b);
    const bottomLexile = lexileInfo.reduce((a, b) => a.median < b.median ? a : b);
    const avgMedian = (lexileInfo.reduce((sum, l) => sum + l.median, 0) / lexileInfo.length).toFixed(0);
    const lexileGap = (topLexile.median - bottomLexile.median).toFixed(0);
    const avgRange = (lexileInfo.reduce((sum, l) => sum + l.range, 0) / lexileInfo.length).toFixed(0);
    const avgIQR = (lexileInfo.reduce((sum, l) => sum + l.iqr, 0) / lexileInfo.length).toFixed(0);
    const totalStudents = lexileInfo.reduce((sum, l) => sum + l.studentCount, 0);

    const prompt = `You are an expert educational analyst. Analyze the following ACTUAL Lexile reading level data (English) for ${lexileInfo.length} schools.

**CRITICAL: Use ONLY the actual Lexile values provided. Reference specific school names and exact values.**

**Lexile Level Data:**
${lexileInfo.map(l => `- ${l.name}: 
  * Median Lexile: ${l.median}L
  * 25th Percentile: ${l.p25}L
  * 75th Percentile: ${l.p75}L
  * Interquartile Range (IQR): ${l.iqr}L
  * Full Range: ${l.min}L - ${l.max}L (Spread: ${l.range}L)
  * Students with Data: ${l.studentCount}`).join('\n\n')}

**Calculated Statistics:**
- Highest Median Lexile: ${topLexile.name} with ${topLexile.median}L
- Lowest Median Lexile: ${bottomLexile.name} with ${bottomLexile.median}L
- Lexile Gap: ${lexileGap}L difference between highest and lowest
- Average Median Lexile: ${avgMedian}L across all schools
- Average Range Spread: ${avgRange}L
- Average IQR: ${avgIQR}L
- Total Students: ${totalStudents}

**Your Analysis Must:**
1. Compare schools using ACTUAL Lexile values (mention specific school names and exact values in L)
2. Identify which school has the highest/lowest reading comprehension and by how many Lexile points
3. Calculate and mention the Lexile gap between schools
4. Analyze the range and IQR to discuss reading level consistency/variability
5. Reference specific Lexile values and gaps

Return ONLY a JSON object with:
{
  "analysis": "3-4 sentence detailed analysis. MUST include specific school names, exact Lexile values, and the ${lexileGap}L gap. Example: '${topLexile.name} demonstrates the highest reading comprehension with a median Lexile level of ${topLexile.median}L, ${(topLexile.median - parseFloat(avgMedian)).toFixed(0)}L above the average of ${avgMedian}L. ${bottomLexile.name} shows the lowest median at ${bottomLexile.median}L, creating a ${lexileGap}L reading comprehension gap. The average interquartile range of ${avgIQR}L indicates ${parseFloat(avgIQR) < 200 ? 'relatively consistent' : 'varied'} reading levels within schools.'",
  "keyInsight": "One specific, data-driven insight with actual Lexile values. Example: 'The ${lexileGap}L gap between ${topLexile.name} (${topLexile.median}L) and ${bottomLexile.name} (${bottomLexile.median}L) represents approximately ${(lexileGap / parseFloat(avgMedian) * 100).toFixed(1)}% difference in reading comprehension levels, indicating significant variability in English reading proficiency across schools.'"
}`;

    let model;
    let result;
    let response;
    let text;
    
    try {
      model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash-lite' });
      result = await model.generateContent(prompt);
      response = await result.response;
      text = response.text();
    } catch (e) {
      if (e.message?.includes('not found') || e.message?.includes('404')) {
        try {
          model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });
          result = await model.generateContent(prompt);
          response = await result.response;
          text = response.text();
        } catch (e2) {
          throw e2;
        }
      } else {
        throw e;
      }
    }

    const jsonText = text.trim().replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
    return JSON.parse(jsonText);
  } catch (err) {
    console.error('Error generating Lexile analysis:', err);
    const validLexile = lexileData.filter(l => l.median !== null && l.median !== undefined);
    if (validLexile.length === 0) return null;
    
    const topLexile = validLexile.reduce((a, b) => (a.median || 0) > (b.median || 0) ? a : b);
    const bottomLexile = validLexile.reduce((a, b) => (a.median || 0) < (b.median || 0) ? a : b);
    const avgMedian = (validLexile.reduce((sum, l) => sum + (l.median || 0), 0) / validLexile.length).toFixed(0);
    const lexileGap = ((topLexile.median || 0) - (bottomLexile.median || 0)).toFixed(0);
    const gapPercent = ((lexileGap / parseFloat(avgMedian)) * 100).toFixed(1);
    
    return {
      analysis: `${topLexile.schoolName} demonstrates the highest reading comprehension with a median Lexile level of ${topLexile.median}L, ${((topLexile.median || 0) - parseFloat(avgMedian)).toFixed(0)}L above the average of ${avgMedian}L. ${bottomLexile.schoolName} shows the lowest median at ${bottomLexile.median}L, creating a ${lexileGap}L reading comprehension gap between schools.`,
      keyInsight: `The ${lexileGap}L gap between ${topLexile.schoolName} (${topLexile.median}L) and ${bottomLexile.schoolName} (${bottomLexile.median}L) represents approximately ${gapPercent}% difference in reading comprehension levels, indicating significant variability in English reading proficiency.`
    };
  }
}

// Generate AI insights for school comparison (overall insights)
export async function generateSchoolComparisonInsights({ schools, growthMetrics, dokLevels, lexileData }) {
  const apiKey = process.env.GEMINI_API_KEY;
  
  if (!apiKey) {
    return getFallbackComparisonInsights({ schools, growthMetrics, dokLevels, lexileData });
  }

  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    
    // Build detailed data structure for AI analysis
    const schoolDetails = schools.map(s => {
      const growth = growthMetrics.find(g => g.schoolId === s.schoolId);
      const dok = dokLevels.find(d => d.schoolId === s.schoolId);
      const lexile = lexileData && lexileData.length > 0 ? lexileData.find(l => l.schoolId === s.schoolId) : null;
      
      return {
        name: s.schoolName,
        overall: {
          averageRITScore: s.averageRITScore,
          studentCount: s.studentCount,
          assessmentCount: s.assessmentCount,
          minScore: s.minScore,
          maxScore: s.maxScore,
          scoreRange: s.maxScore - s.minScore
        },
        growth: growth ? {
          boyAvg: growth.boyAvg,
          eoyAvg: growth.eoyAvg,
          growth: growth.growth,
          hasData: growth.growth !== null
        } : { hasData: false },
        dok: dok ? {
          dok1: dok.dokLevels.find(d => d.dokLevel === 1)?.pct || 0,
          dok2: dok.dokLevels.find(d => d.dokLevel === 2)?.pct || 0,
          dok3: dok.dokLevels.find(d => d.dokLevel === 3)?.pct || 0,
          dok4: dok.dokLevels.find(d => d.dokLevel === 4)?.pct || 0,
          averageDOK: (dok.dokLevels.reduce((sum, d) => sum + d.pct, 0) / dok.dokLevels.length).toFixed(1)
        } : null,
        lexile: lexile ? {
          median: lexile.median,
          p25: lexile.p25,
          p75: lexile.p75,
          min: lexile.min,
          max: lexile.max,
          range: lexile.max - lexile.min,
          studentCount: lexile.studentCount
        } : null
      };
    });

    const prompt = `You are an expert educational analyst. Analyze the following ACTUAL school comparison data with REAL scores and metrics. Base ALL your insights, findings, and recommendations ONLY on the actual numbers provided below.

**CRITICAL: Use ONLY the actual scores and metrics provided. Do NOT make assumptions or use placeholder data.**

**School Comparison Data (Actual Scores):**

${schoolDetails.map((school, idx) => `
**${school.name}:**
- Overall Performance:
  * Average Growth Metric Score: ${school.overall.averageRITScore}
  * Total Students: ${school.overall.studentCount}
  * Total Assessments: ${school.overall.assessmentCount}
  * Score Range: ${school.overall.minScore} - ${school.overall.maxScore} (Range: ${school.overall.scoreRange})
${school.growth.hasData ? `
- Growth Metrics (BOY to EOY):
  * Beginning of Year (BOY) Average: ${school.growth.boyAvg}
  * End of Year (EOY) Average: ${school.growth.eoyAvg}
  * Growth: ${school.growth.growth >= 0 ? '+' : ''}${school.growth.growth} growth metric points
  * Growth Percentage: ${school.growth.boyAvg ? ((school.growth.growth / school.growth.boyAvg) * 100).toFixed(1) : 'N/A'}%` : `
- Growth Metrics: No data available`}
${school.dok ? `
- DOK Level Performance (% Correct):
  * DOK Level 1: ${school.dok.dok1}%
  * DOK Level 2: ${school.dok.dok2}%
  * DOK Level 3: ${school.dok.dok3}%
  * DOK Level 4: ${school.dok.dok4}%
  * Average DOK Performance: ${school.dok.averageDOK}%` : `
- DOK Level Performance: No data available`}
${school.lexile ? `
- Lexile Levels (English Reading):
  * Median Lexile: ${school.lexile.median}L
  * 25th Percentile: ${school.lexile.p25}L
  * 75th Percentile: ${school.lexile.p75}L
  * Range: ${school.lexile.min}L - ${school.lexile.max}L (Spread: ${school.lexile.range}L)
  * Students with Lexile Data: ${school.lexile.studentCount}` : `
- Lexile Levels: No data available`}
`).join('\n---\n')}

**Analysis Requirements:**
1. Compare schools using ACTUAL numbers (growth metric scores, percentages, growth values)
2. Calculate and reference specific differences (e.g., "School A scores 15 growth metric points higher than School B")
3. Identify patterns based on REAL data (e.g., "School A shows 12% higher DOK Level 3 performance")
4. Provide recommendations based on ACTUAL performance gaps
5. Reference specific metrics in all insights (use exact numbers from the data above)

**Your Task:**
Provide a comprehensive JSON response analyzing the ACTUAL data above:

1. **executiveSummary**: 2-3 sentences comparing schools using actual growth metric scores, growth numbers, and key metrics
2. **keyFindings**: 3-5 findings, each referencing specific numbers (e.g., "School A's average growth metric score of ${schoolDetails[0]?.overall.averageRITScore} is X points higher than School B's ${schoolDetails[1]?.overall.averageRITScore}")
3. **strengths**: For each school, list strengths with actual metrics (e.g., "Achieved ${schoolDetails[0]?.growth.growth} growth metric point growth from BOY to EOY")
4. **areasForImprovement**: For each school, list improvement areas with actual gaps (e.g., "DOK Level 4 performance at ${schoolDetails[0]?.dok?.dok4}% is below target of 60%")
5. **growthAnalysis**: 2-3 sentences comparing actual growth numbers, BOY/EOY scores, and growth rates
6. **dokAnalysis**: 2-3 sentences comparing actual DOK percentages across levels, identifying which school performs better at which DOK levels
7. **lexileAnalysis**: 2-3 sentences comparing actual Lexile medians, ranges, and percentiles (or null if no data)
8. **recommendations**: 5-7 actionable recommendations based on actual performance gaps and scores
9. **priorityActions**: 3-5 high-priority actions addressing the largest actual performance gaps

**IMPORTANT:** Every insight must reference actual numbers from the data above. Do not use generic statements. Use "growth metric score" instead of "RIT score" throughout.

Return ONLY valid JSON in this format:
{
  "executiveSummary": "...",
  "keyFindings": ["...", "..."],
  "strengths": {"${schoolDetails[0]?.name || 'School 1'}": ["...", "..."], ...},
  "areasForImprovement": {"${schoolDetails[0]?.name || 'School 1'}": ["...", "..."], ...},
  "growthAnalysis": "...",
  "dokAnalysis": "...",
  "lexileAnalysis": "...",
  "recommendations": ["...", "..."],
  "priorityActions": ["...", "..."]
}`;

    let model;
    let result;
    let response;
    let text;
    
    try {
      model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash-lite' });
      result = await model.generateContent(prompt);
      response = await result.response;
      text = response.text();
    } catch (e) {
      if (e.message?.includes('not found') || e.message?.includes('404')) {
        try {
          model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });
          result = await model.generateContent(prompt);
          response = await result.response;
          text = response.text();
        } catch (e2) {
          return getFallbackComparisonInsights({ schools, growthMetrics, dokLevels, lexileData });
        }
      } else {
        throw e;
      }
    }

    // Parse JSON response
    let jsonText = text.trim();
    if (jsonText.startsWith('```json')) {
      jsonText = jsonText.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
    } else if (jsonText.startsWith('```')) {
      jsonText = jsonText.replace(/```\n?/g, '').trim();
    }
    
    const insights = JSON.parse(jsonText);
    return insights;
  } catch (err) {
    console.error('Error generating school comparison insights:', err);
    return getFallbackComparisonInsights({ schools, growthMetrics, dokLevels, lexileData });
  }
}

function getFallbackComparisonInsights({ schools, growthMetrics, dokLevels, lexileData }) {
  if (!schools || schools.length === 0) {
    return {
      executiveSummary: 'No school data available for comparison.',
      keyFindings: [],
      strengths: {},
      areasForImprovement: {},
      growthAnalysis: 'No growth data available.',
      dokAnalysis: 'No DOK data available.',
      lexileAnalysis: null,
      recommendations: [],
      priorityActions: []
    };
  }

  const topSchool = schools.reduce((a, b) => a.averageRITScore > b.averageRITScore ? a : b);
  const bottomSchool = schools.reduce((a, b) => a.averageRITScore < b.averageRITScore ? a : b);
  const avgRIT = Math.round(schools.reduce((sum, s) => sum + s.averageRITScore, 0) / schools.length);
  const totalStudents = schools.reduce((sum, s) => sum + s.studentCount, 0);
  const performanceGap = topSchool.averageRITScore - bottomSchool.averageRITScore;
  
  // Analyze growth metrics
  const growthAnalysis = [];
  growthMetrics.forEach(g => {
    if (g.growth !== null) {
      growthAnalysis.push(`${g.schoolName}: ${g.growth >= 0 ? '+' : ''}${g.growth} growth metric points (BOY: ${g.boyAvg || 'N/A'}, EOY: ${g.eoyAvg || 'N/A'})`);
    }
  });
  
  // Analyze DOK levels
  const dokAnalysis = [];
  dokLevels.forEach(d => {
    const dokStr = d.dokLevels.map(dl => `DOK ${dl.dokLevel}: ${dl.pct}%`).join(', ');
    dokAnalysis.push(`${d.schoolName}: ${dokStr}`);
  });
  
  // Analyze Lexile
  const lexileAnalysis = [];
  if (lexileData && lexileData.length > 0) {
    lexileData.forEach(l => {
      if (l.median) {
        lexileAnalysis.push(`${l.schoolName}: Median ${l.median}L (Range: ${l.min || 'N/A'}-${l.max || 'N/A'}L)`);
      }
    });
  }
  
  const strengths = {};
  const areasForImprovement = {};
  
  schools.forEach(school => {
    const growth = growthMetrics.find(g => g.schoolId === school.schoolId);
    const dok = dokLevels.find(d => d.schoolId === school.schoolId);
    
    strengths[school.schoolName] = [];
    areasForImprovement[school.schoolName] = [];
    
    // Strengths based on actual scores
    if (school.averageRITScore >= avgRIT) {
      strengths[school.schoolName].push(`Above-average growth metric score of ${school.averageRITScore} (average: ${avgRIT})`);
    }
    if (growth && growth.growth !== null && growth.growth > 0) {
      strengths[school.schoolName].push(`Positive growth of ${growth.growth} growth metric points from BOY (${growth.boyAvg}) to EOY (${growth.eoyAvg})`);
    }
    if (dok) {
      const highDOK = dok.dokLevels.filter(d => d.dokLevel >= 3 && d.pct >= 50);
      if (highDOK.length > 0) {
        strengths[school.schoolName].push(`Strong performance in higher-order thinking: ${highDOK.map(d => `DOK ${d.dokLevel} at ${d.pct}%`).join(', ')}`);
      }
    }
    if (lexileData && lexileData.length > 0) {
      const lexile = lexileData.find(l => l.schoolId === school.schoolId);
      if (lexile && lexile.median) {
        strengths[school.schoolName].push(`Median Lexile level of ${lexile.median}L for English reading`);
      }
    }
    
    // Areas for improvement based on actual scores
    if (school.averageRITScore < avgRIT) {
      areasForImprovement[school.schoolName].push(`Growth metric score of ${school.averageRITScore} is below average of ${avgRIT} (gap: ${avgRIT - school.averageRITScore} points)`);
    }
    if (growth && (growth.growth === null || growth.growth < 0)) {
      areasForImprovement[school.schoolName].push(`Growth needs attention: ${growth.growth === null ? 'No growth data' : `Negative growth of ${growth.growth} growth metric points`}`);
    }
    if (dok) {
      const lowDOK = dok.dokLevels.filter(d => d.dokLevel >= 3 && d.pct < 50);
      if (lowDOK.length > 0) {
        areasForImprovement[school.schoolName].push(`Lower performance in higher-order thinking: ${lowDOK.map(d => `DOK ${d.dokLevel} at ${d.pct}%`).join(', ')}`);
      }
    }
  });
  
  return {
    executiveSummary: `Comparison of ${schools.length} schools shows ${topSchool.schoolName} leading with an average growth metric score of ${topSchool.averageRITScore}, while ${bottomSchool.schoolName} shows room for improvement at ${bottomSchool.averageRITScore}. The performance gap is ${performanceGap} growth metric points.`,
    keyFindings: [
      `Performance gap of ${performanceGap} growth metric points between ${topSchool.schoolName} (${topSchool.averageRITScore}) and ${bottomSchool.schoolName} (${bottomSchool.averageRITScore})`,
      `Total of ${totalStudents} students across all schools with an average growth metric score of ${avgRIT}`,
      growthAnalysis.length > 0 ? `Growth patterns: ${growthAnalysis.join('; ')}` : 'Limited growth data available',
      dokAnalysis.length > 0 ? `DOK performance: ${dokAnalysis.join('; ')}` : 'Limited DOK data available',
      lexileAnalysis.length > 0 ? `Lexile levels: ${lexileAnalysis.join('; ')}` : 'No Lexile data available'
    ].filter(Boolean),
    strengths,
    areasForImprovement,
    growthAnalysis: growthAnalysis.length > 0 
      ? `Growth analysis: ${growthAnalysis.join('. ')}. ${topSchool.schoolName} shows the highest overall performance at ${topSchool.averageRITScore} growth metric score.`
      : 'Insufficient growth data available for detailed analysis.',
    dokAnalysis: dokAnalysis.length > 0
      ? `DOK level analysis: ${dokAnalysis.join('. ')}. Schools show varying strengths across different depth of knowledge levels.`
      : 'Insufficient DOK data available for detailed analysis.',
    lexileAnalysis: lexileAnalysis.length > 0
      ? `Lexile analysis: ${lexileAnalysis.join('. ')}. Reading comprehension levels vary across schools.`
      : null,
    recommendations: [
      `Address the ${performanceGap}-point growth metric gap between top and bottom performing schools`,
      'Implement targeted interventions for schools below average growth metric score',
      'Focus on improving DOK Level 3 and 4 performance for higher-order thinking',
      'Monitor and support growth trajectories, especially for schools with negative or minimal growth',
      'Share best practices from higher-performing schools',
      lexileAnalysis.length > 0 ? 'Enhance reading comprehension strategies based on Lexile data' : null
    ].filter(Boolean),
    priorityActions: [
      `Close the ${performanceGap}-point performance gap between ${topSchool.schoolName} and ${bottomSchool.schoolName}`,
      'Improve average growth metric scores across all schools',
      'Enhance higher-order thinking skills (DOK 3-4)'
    ]
  };
}

export async function generateAdminCompetencyInterpretation({ competencyCode, competencyName, scorePct, context = {} }) {
  const apiKey = process.env.GEMINI_API_KEY;
  const schoolNames = context.schoolNames || [];
  const gradeName = context.gradeName || '';
  const subjectName = context.subjectName || '';
  const contextLine = [
    schoolNames.length > 0 ? `Schools: ${schoolNames.join(', ')}` : '',
    gradeName ? `Grade: ${gradeName}` : '',
    subjectName ? `Subject: ${subjectName}` : ''
  ].filter(Boolean).join('. ') || 'Overall report context.';

  if (!apiKey?.trim()) {
    return getAdminFallbackInterpretation(competencyName, scorePct);
  }

  const prompt = `You are an expert education advisor for school and district reports. Write ONE or TWO short sentences for the "Interpretation" column of a Competency Overview table.

Competency: ${competencyName} (${competencyCode})
Aggregated score: ${scorePct}%
Report context: ${contextLine}

Requirements:
- Be ACTIONABLE and SUGGESTIVE: tell the reader what to do next, what to reinforce, or what to improve (e.g. "Consider targeted practice in X"; "Reinforce Y in small groups"; "Celebrate and extend with Z").
- Address school/instruction level (teachers, curriculum), not individual students.
- Keep total length to 1-2 sentences (max ~30 words). No bullet points, no quotes.
- Reply with ONLY the interpretation text, nothing else.`;

  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    let model;
    let result;
    let response;
    let text;
    try {
      model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash-lite' });
      result = await model.generateContent(prompt);
      response = await result.response;
      text = response.text();
    } catch (e) {
      if (e.message?.includes('not found') || e.message?.includes('404')) {
        try {
          model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });
          result = await model.generateContent(prompt);
          response = await result.response;
          text = response.text();
        } catch (e2) {
          return getAdminFallbackInterpretation(competencyName, scorePct);
        }
      } else {
        throw e;
      }
    }

    const interpretation = (text || '').trim().replace(/^["']|["']$/g, '').replace(/\n/g, ' ').replace(/\s+/g, ' ').trim();
    if (interpretation.length >= 10) return interpretation;
    return getAdminFallbackInterpretation(competencyName, scorePct);
  } catch (err) {
    console.error('Error generating admin competency interpretation:', err);
    return getAdminFallbackInterpretation(competencyName, scorePct);
  }
}

function getAdminFallbackInterpretation(competencyName, scorePct, children = []) {
  const name = competencyName || 'this competency';
  const list = Array.isArray(children) ? children : [];
  if (list.length > 0) {
    const sorted = [...list].sort((a, b) => (Number(a.scorePct) || 0) - (Number(b.scorePct) || 0));
    const weakest = sorted.slice(0, 2).map((c) => c.competencyName || c.competencyCode).filter(Boolean);
    const strongest = sorted.slice(-1).map((c) => c.competencyName || c.competencyCode).filter(Boolean);
    const focus = weakest.length ? ` Focus on ${weakest.join(' and ')} to lift the overall ${name} score.` : '';
    if (scorePct >= 75) return `Overall strength in ${name}.${focus}`;
    if (scorePct >= 50) return `Mixed performance in ${name}.${focus}`;
    return `Priority support needed in ${name}.${focus || (strongest.length ? ` Reinforce ${strongest[0]} while addressing key gaps.` : '')}`;
  }
  if (scorePct >= 75) return `Consider reinforcing and extending ${name} across the cohort.`;
  if (scorePct >= 50) return `Focus on targeted support and practice for ${name}.`;
  return `Prioritize instruction and resources to improve ${name}.`;
}

/**
 * Generate ALL competency overview interpretations in ONE Gemini call (batch).
 * One API request = one AI response. Used by admin Competency Overview.
 * @param {Object} params
 * @param {Array<{competencyId: number, competencyCode: string, competencyName: string, scorePct: number}>} params.items
 * @param {Object} [params.context] - { schoolNames?, gradeName?, subjectName? }
 * @returns {Promise<Object>} - { [competencyId]: string }
 */
export async function generateAdminCompetencyInterpretationsBatch({ items = [], context = {} }) {
  const apiKey = process.env.GEMINI_API_KEY;
  const schoolNames = context.schoolNames || [];
  const gradeName = context.gradeName || '';
  const subjectName = context.subjectName || '';
  const contextLine = [
    schoolNames.length > 0 ? `Schools: ${schoolNames.join(', ')}` : '',
    gradeName ? `Grade: ${gradeName}` : '',
    subjectName ? `Subject: ${subjectName}` : ''
  ].filter(Boolean).join('. ') || 'Overall report context.';

  const interpretations = {};
  if (items.length === 0) return interpretations;
  for (const item of items) {
    const id = item.competencyId != null ? Number(item.competencyId) : null;
    if (id != null) interpretations[id] = getAdminFallbackInterpretation(item.competencyName || '', Number(item.scorePct) || 0, item.children || []);
  }

  if (!apiKey?.trim()) return interpretations;

  const listText = items.map((item, idx) => {
    const id = item.competencyId != null ? Number(item.competencyId) : idx;
    const base = `- ID ${id}: "${item.competencyName || ''}" (${item.competencyCode || ''}) — Score: ${Number(item.scorePct) || 0}%`;
    const children = Array.isArray(item.children) ? item.children : [];
    if (!children.length) return base;
    const sorted = [...children].sort((a, b) => (Number(a.scorePct) || 0) - (Number(b.scorePct) || 0));
    const weakest = sorted.slice(0, 2).map((c) => `${c.competencyName || c.competencyCode} ${Number(c.scorePct) || 0}%`).filter(Boolean);
    const strongest = sorted.slice(-2).reverse().map((c) => `${c.competencyName || c.competencyCode} ${Number(c.scorePct) || 0}%`).filter(Boolean);
    return `${base}\n  Children (weakest→strongest): ${weakest.join(' · ')}${strongest.length ? ` … ${strongest.join(' · ')}` : ''}`;
  }).join('\n');

  const prompt = `You are an expert education advisor for school and district reports. For the Competency Overview table, write ONE short actionable interpretation (1-2 sentences, max ~30 words) for EACH competency below. Each interpretation must be ACTIONABLE and SUGGESTIVE (what to do next, reinforce, or improve; address school/instruction level, not students).

Important rule for PARENT competencies (items that include a "Children" line): base the interpretation on the child breakdown. Call out the weakest 1-2 sub-competencies to prioritize, and acknowledge any strong areas to maintain. Avoid generic statements that treat the parent as a standalone skill.

Report context: ${contextLine}

Competencies and scores:
${listText}

Reply with ONLY a valid JSON object. No markdown, no code block, no other text. Keys must be the competency IDs (numbers), values must be the interpretation strings. Example:
{"123":"Consider targeted practice in vocabulary.","456":"Reinforce reading comprehension in small groups."}

JSON:`;

  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    let model;
    let result;
    let response;
    let text;
    try {
      model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash-lite' });
      result = await model.generateContent(prompt);
      response = await result.response;
      text = response.text();
    } catch (e) {
      if (e.message?.includes('not found') || e.message?.includes('404')) {
        model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });
        result = await model.generateContent(prompt);
        response = await result.response;
        text = response.text();
      } else throw e;
    }
    text = (text || '').trim().replace(/^```\w*\n?|```\s*$/g, '').trim();
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === 'object') {
      for (const item of items) {
        const id = item.competencyId != null ? Number(item.competencyId) : null;
        if (id == null) continue;
        const val = parsed[id] ?? parsed[String(id)];
        if (typeof val === 'string' && val.trim()) interpretations[id] = val.trim();
      }
    }
  } catch (err) {
    console.error('Error in generateAdminCompetencyInterpretationsBatch:', err);
  }
  return interpretations;
}

/**
 * Generate 5+ actionable bullet points for the Competency Actionables section (admin report).
 * Based on applied filters (schools, grades, subject) and selected competency framework.
 * @param {Object} params
 * @param {Object} [params.context] - { schoolNames?: string[], gradeName?: string, subjectName?: string }
 * @param {string} [params.frameworkName] - e.g. CCSS ELA/Literacy
 * @param {string} [params.frameworkCode] - e.g. CCSS.ELA
 * @param {string} [params.competencySummary] - Optional short summary of competency performance (e.g. "Language 80%, Reading 60%...")
 * @returns {Promise<string[]>} - At least 5 actionable bullet points (what to improve, what to do)
 */
export async function generateCompetencyActionables({ context = {}, frameworkName = '', frameworkCode = '', competencySummary = '' }) {
  const apiKey = process.env.GEMINI_API_KEY;
  const schoolNames = context.schoolNames || [];
  const gradeName = context.gradeName || '';
  const subjectName = context.subjectName || '';
  const contextLine = [
    schoolNames.length > 0 ? `Schools: ${schoolNames.join(', ')}` : 'All schools',
    gradeName ? `Grade(s): ${gradeName}` : 'All grades',
    subjectName ? `Subject: ${subjectName}` : 'All subjects',
  ].filter(Boolean).join('. ');

  const fallback = [
    'Review and reinforce lower-performing competencies with targeted instruction.',
    'Use formative assessments to identify gaps before summative tests.',
    'Provide differentiated support for struggling learners.',
    'Align lesson plans with the competency framework and track coverage.',
    'Schedule periodic review cycles to consolidate learning.',
  ];

  if (!apiKey?.trim()) return fallback;

  const prompt = `You are an expert education advisor for school and district reports. Based on the following report context, suggest AT LEAST 5 specific, actionable bullet points on WHERE to improve and WHAT to do to improve. Be concrete and practical (e.g. "Prioritize X in weekly planning", "Introduce Y practice for grade Z"). Address the school/instruction level (teachers, curriculum leads), not individual students.

Report context: ${contextLine}
Competency framework: ${frameworkName} (${frameworkCode})
${competencySummary ? `Competency performance summary:\n${competencySummary}` : ''}

Requirements:
- Output exactly a JSON array of strings. Example: ["First actionable point.", "Second point.", ...]
- Minimum 5 bullet points. Each point one full sentence.
- No markdown, no code block wrapper, no numbering in the text—just the JSON array.
- Reply with ONLY the JSON array, nothing else.`;

  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    let model;
    let result;
    let response;
    let text;
    try {
      model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash-lite' });
      result = await model.generateContent(prompt);
      response = await result.response;
      text = response.text();
    } catch (e) {
      if (e.message?.includes('not found') || e.message?.includes('404')) {
        model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });
        result = await model.generateContent(prompt);
        response = await result.response;
        text = response.text();
      } else throw e;
    }
    text = (text || '').trim().replace(/^```\w*\n?|```\s*$/g, '').trim();
    const arr = JSON.parse(text);
    if (Array.isArray(arr) && arr.length >= 5) {
      return arr.filter((x) => typeof x === 'string' && x.trim()).slice(0, 15);
    }
  } catch (err) {
    console.error('Error in generateCompetencyActionables:', err);
  }
  return fallback;
}

/**
 * Generate questions using AI based on metadata
 * @param {Object} params - Generation parameters
 * @param {number} params.subjectId - Subject ID
 * @param {string} params.subjectName - Subject name
 * @param {number} params.gradeId - Grade ID
 * @param {string} params.gradeName - Grade name
 * @param {Array} params.questionTypes - Array of {type: string, count: number} (e.g., [{type: 'MCQ', count: 2}, {type: 'ShortAnswer', count: 2}])
 * @param {Array} params.dokLevels - Array of DOK levels (1-4) or ['all']
 * @param {string} params.standard - Standard framework/code (CCSS, NGSS, etc.)
 * @param {string} params.contextTopic - Context/topic description
 * @param {number} params.totalQuestions - Total number of questions to generate
 * @param {Object} params.options - Optional parameters
 * @param {string} params.options.difficultyRange - Difficulty range (e.g., "100-200")
 * @param {boolean} params.options.imagesAllowed - Whether images are allowed
 * @param {string} params.options.constraints - Additional constraints
 * @returns {Promise<Array>} - Array of generated question objects
 */
export async function generateQuestions({
  subjectId,
  subjectName,
  gradeId,
  gradeName,
  questionTypes,
  dokLevels,
  standard,
  contextTopic,
  totalQuestions,
  competencies = [],
  options = {}
}) {
  const apiKey = process.env.GEMINI_API_KEY;
  
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in environment variables');
  }

  if (!apiKey.trim()) {
    throw new Error('GEMINI_API_KEY is empty. Please add your Gemini API key to the .env file');
  }

  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    
    // Build question type distribution string
    const questionTypeDistribution = questionTypes.map(qt => `${qt.count} ${qt.type}`).join(', ');
    
    // Build DOK levels string
    const dokLevelsStr = dokLevels.includes('all') 
      ? 'all DOK levels (1-4)' 
      : dokLevels.sort((a, b) => a - b).join(', ');
    
    // Build competencies string for prompt
    const competenciesStr = competencies.length > 0
      ? `\n**Competencies to align with (REQUIRED – generate questions based on these):**
Use the competency **name** and **description** as the primary context for what each question should assess. The **code** is for identification only.
- You MUST generate questions that are directly relevant to the knowledge/skills described in these competencies.
- For EACH question, assign exactly 1–3 competency IDs from the list below (choose the 1–3 most relevant to that specific question). Do NOT assign more than 3 competencies to any question.

**Available Competencies (use only these IDs; select 1–3 per question):**
${competencies.map(c => `- ID ${c.id}: ${c.code} — ${c.name}${c.description ? ` — ${c.description}` : ''}`).join('\n')}`
      : '';
    
    // Build constraints section with strict enforcement
    let constraintsSection = '';
    if (options.constraints && options.constraints.trim()) {
      const constraintsList = options.constraints.split(',').map(c => c.trim()).filter(c => c);
      if (constraintsList.length > 0) {
        constraintsSection = `\n\n**CRITICAL CONSTRAINTS - MUST BE STRICTLY ENFORCED:**
${constraintsList.map(constraint => `- ABSOLUTELY FORBIDDEN: Do NOT generate any questions related to, mentioning, or involving "${constraint}" in ANY way
  * Do NOT use the word "${constraint}" or any variations of it
  * Do NOT reference concepts, topics, or contexts related to "${constraint}"
  * Do NOT create scenarios, examples, or situations involving "${constraint}"
  * Completely AVOID and EXCLUDE anything associated with "${constraint}"`).join('\n')}

**VIOLATION CONSEQUENCES:**
If you generate ANY question that violates these constraints, the entire generation will be rejected. You MUST strictly adhere to these forbidden topics/words.`;
      }
    }
    
    // Build prompt
    const prompt = `You are an expert educational content creator specializing in assessment item development. Generate high-quality, standards-aligned questions for a ${gradeName} ${subjectName} assessment.

**Generation Parameters:**
- Subject: ${subjectName}
- Grade: ${gradeName}
- Total Questions: ${totalQuestions}
- Question Type Distribution: ${questionTypeDistribution}
- DOK Levels: ${dokLevelsStr}
- Standard Framework: ${standard || 'Not specified'}
- Context/Topic: ${contextTopic || 'General subject content'}
${options.difficultyRange ? `- Difficulty Range: ${options.difficultyRange} (Growth Metric Score)` : ''}
${(options.lexileMin != null && options.lexileMax != null) ? `- Lexile Range: ${options.lexileMin}L–${options.lexileMax}L (K12 Lexile scale; each question MUST include a single "lexile" value within this range)` : ''}
${options.imagesAllowed === false ? '- Images: NOT allowed' : '- Images: Allowed (but do not generate image-based questions for now)'}${constraintsSection}${competenciesStr}

**Question Types to Generate:**
${questionTypes.map(qt => `- ${qt.count}x ${qt.type}`).join('\n')}

**Requirements for Each Question:**

1. **CRITICAL CONSTRAINT - Self-Contained Questions Only:**
   - All questions MUST be self-contained and answerable WITHOUT external context.
   - DO NOT generate questions about:
     * Specific stories, chapters, or texts (e.g., "What happened at the beginning of the story?")
     * Characters from books (e.g., "Who is the main character? Describe them.")
     * Plot points that require reading a specific text (e.g., "What is the problem in the story?")
     * Any content that assumes knowledge of curriculum materials not provided
   - ONLY generate questions that provide all necessary information within the question itself.
   - Example GOOD: "Which of the following is the capital of France?" (self-contained)
   - Example BAD: "What is the main idea of the story we read?" (requires external context)

2. **Core Content:**
   - questionText: Clear, grade-appropriate question stem
   - description: Instructions/guidance (especially for ShortAnswer/Essay)
   - options: Array of 4 options for MCQ/MultipleSelect, 2 for TrueFalse, empty for others
   - correctAnswer: Correct answer(s) in appropriate format

3. **Quality Layer:**
   - feedbackCorrect: Encouraging feedback for correct answer
   - feedbackIncorrect: Constructive feedback explaining common misconceptions
   - expectedTimeSec: Realistic time estimate (30s for MCQ/TrueFalse, 60-120s for ShortAnswer/Essay, etc.)

4. **Tagging Layer:**
   - standard: The standard code/framework provided
   - standardFocus: Sub-parameter/focus area within the standard (e.g., "evidence", "inference", "modeling")
   - dokLevel: Appropriate DOK level (1-4) based on question complexity
   - contentFocus: Content focus description aligned with DOK level
   - difficultyLevel: Growth Metric Score (100-350) Where 100 means easiest questions possible based on the context and 350 means the most difficult questions possible based appropriate for grade and DOK level
   - competencyIds: Array of 1–3 competency IDs from the available competencies list that are most relevant to THIS question. Maximum 3. Use only IDs from the list above.
${(options.lexileMin != null && options.lexileMax != null) ? `   - lexile: A single number (integer) between ${options.lexileMin} and ${options.lexileMax} (K12 Lexile measure for this question's text complexity). REQUIRED when Lexile range is specified.` : ''}

**Question Type Specifications:**

- **MCQ (Multiple Choice)**: 4 options, one correct, clear distractors
- **MultipleSelect**: 4 options, 2-3 correct answers
- **TrueFalse**: 2 options (True/False), one correct
- **FillInBlank**: Question text with blanks (use ___ or {0}, {1}). MUST provide fillInBlanks array: [{"options": ["option1", "option2", ...], "correctIndex": 0}, ...]. Each blank MUST have at least 2 options. And for each blank compulsarily use 3 underscores (___) ONLY, not 4 not 2, 3 Underscores exactly for each blank.
- **Matching**: Left column items and right column items, provide correct pairs. MUST provide matchingPairs array: [{"leftItem": "item1", "rightItem": "match1", "correctMatch": 0}, ...] OR questionMetadata with leftItems/rightItems/correctPairs structure.
- **ShortAnswer**: Open-ended, requires 2-3 sentence response, max 100 words
- **Essay**: Open-ended, requires detailed response, no word limit

**Response Format:**
You MUST respond with ONLY a valid JSON array. Each question must be a complete object:

[
  {
    "questionType": "MCQ",
    "questionText": "Full question text here",
    "description": "Instructions if needed",
    "options": ["Option A", "Option B", "Option C", "Option D"],
    "correctAnswer": 0,
    "correctAnswerIndices": [0],
    "fillInBlanks": [{"options": ["option1", "option2"], "correctIndex": 0}], // For FillInBlank: array of blank objects, each with options array (min 2) and correctIndex
    "matchingPairs": [{"leftItem": "left1", "rightItem": "right1", "correctMatch": 0}], // For Matching: array of pair objects
    "dokLevel": 2,
    "standard": "${standard || 'N/A'}",
    "standardFocus": "specific focus area",
    "contentFocus": "Detailed content focus description",
    "difficultyLevel": 225,
    "expectedTimeSec": 30,
    "feedbackCorrect": "Excellent! You correctly identified...",
    "feedbackIncorrect": "Not quite. The correct answer is... because...",
    "competencyIds": [1, 3]${(options.lexileMin != null && options.lexileMax != null) ? ',\n    "lexile": 500' : ''}
  },
  ...
]

**Important:**
- Generate EXACTLY ${totalQuestions} questions
- Distribute question types as specified: ${questionTypeDistribution}
- Distribute DOK levels appropriately: ${dokLevelsStr}
- Each question must be complete and ready for use
- Ensure questions are age-appropriate and aligned with ${gradeName} level
- For FillInBlank: MUST provide fillInBlanks array (NOT questionMetadata). Format: [{"options": ["option1", "option2", "option3"], "correctIndex": 0}, {"options": ["optionA", "optionB"], "correctIndex": 1}]. Each blank MUST have at least 2 options. The correctIndex is the 0-based index of the correct option.
- For Matching: MUST provide matchingPairs array OR questionMetadata. Format for matchingPairs: [{"leftItem": "left1", "rightItem": "right1", "correctMatch": 0}, ...]. Format for questionMetadata: {"leftItems": [...], "rightItems": [...], "correctPairs": [{"left": 0, "right": 1}, ...]}. Must have at least 2 pairs.
- For MultipleSelect, correctAnswer should be JSON array of indices: [0, 2]
- Ensure all questions relate to the context/topic: ${contextTopic || 'general subject content'}
${constraintsSection ? '\n**FINAL REMINDER - CONSTRAINTS VALIDATION:**\nBefore submitting your response, review EVERY question to ensure it does NOT violate any of the CRITICAL CONSTRAINTS listed above. If any question mentions or relates to the forbidden topics/words, REMOVE it and generate a replacement question that complies with all constraints.' : ''}

Now generate the questions:`;


    // Try gemini-2.5-flash-lite first, then fallback
    let model;
    let result;
    let response;
    let text;
    
    try {
      model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash-lite' });
      result = await model.generateContent(prompt);
      response = await result.response;
      text = response.text();
    } catch (flashLiteError) {
      if (flashLiteError.message?.includes('not found') || flashLiteError.message?.includes('404')) {
        console.log('gemini-2.5-flash-lite not available, trying gemini-1.5-pro...');
        try {
          model = genAI.getGenerativeModel({ model: 'gemini-1.5-pro' });
          result = await model.generateContent(prompt);
          response = await result.response;
          text = response.text();
        } catch (proError) {
          if (proError.message?.includes('not found') || proError.message?.includes('404')) {
            console.log('gemini-1.5-pro not available, trying gemini-1.5-flash...');
            try {
              model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });
              result = await model.generateContent(prompt);
              response = await result.response;
              text = response.text();
            } catch (flashError) {
              throw new Error('None of the Gemini models are available. Please check your API key and model access.');
            }
          } else {
            throw proError;
          }
        }
      } else {
        throw flashLiteError;
      }
    }

    // Parse JSON response
    let jsonText = text.trim();
    
    // Remove markdown code blocks if present
    jsonText = jsonText.replace(/```json\n?/g, '').replace(/```\n?/g, '');
    
    // Try to extract JSON array if there's extra text
    const jsonMatch = jsonText.match(/\[[\s\S]*\]/);
    if (jsonMatch) {
      jsonText = jsonMatch[0];
    }
    
    const parsed = JSON.parse(jsonText);
    
    // Validate it's an array
    if (!Array.isArray(parsed)) {
      throw new Error('AI response is not an array of questions');
    }
    
    // Filter out questions that require external curriculum context
    const forbiddenPatterns = [
      /what happened at the beginning/i,
      /what happened at the end/i,
      /what happened in the story/i,
      /what happened in the chapter/i,
      /who is the main character/i,
      /describe the main character/i,
      /what is the problem in the story/i,
      /what is the solution in the story/i,
      /what is the main idea of the story/i,
      /what do you think will happen next/i,
      /why did the character/i,
      /how did the character/i,
      /what did the character do/i,
      /in the story we read/i,
      /in the chapter we read/i,
      /according to the story/i,
      /according to the passage/i,
      /in the passage/i,
      /the story describes/i,
      /the author describes/i,
      /based on the story/i,
      /based on the passage/i,
      /based on the text/i,
      /from the story/i,
      /from the passage/i,
      /read about/i,
      /we learned about/i
    ];
    
    // Build constraint patterns from user-provided constraints
    const constraintPatterns = [];
    if (options.constraints && options.constraints.trim()) {
      const constraintsList = options.constraints.split(',').map(c => c.trim()).filter(c => c);
      constraintsList.forEach(constraint => {
        // Create multiple patterns to catch variations
        const escapedConstraint = constraint.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        constraintPatterns.push(new RegExp(`\\b${escapedConstraint}\\b`, 'i')); // Exact word match
        constraintPatterns.push(new RegExp(`${escapedConstraint}`, 'i')); // Partial match
        constraintPatterns.push(new RegExp(`${escapedConstraint}s\\b`, 'i')); // Plural form
        constraintPatterns.push(new RegExp(`${escapedConstraint}ing\\b`, 'i')); // -ing form
        constraintPatterns.push(new RegExp(`${escapedConstraint}ed\\b`, 'i')); // -ed form
      });
    }
    
    const filteredQuestions = parsed.filter((q, idx) => {
      const questionText = (q.questionText || '').toLowerCase();
      const description = (q.description || '').toLowerCase();
      const options = Array.isArray(q.options) ? q.options.join(' ').toLowerCase() : '';
      const feedbackCorrect = (q.feedbackCorrect || '').toLowerCase();
      const feedbackIncorrect = (q.feedbackIncorrect || '').toLowerCase();
      const combinedText = `${questionText} ${description} ${options} ${feedbackCorrect} ${feedbackIncorrect}`;
      
      // Check forbidden patterns (external context)
      for (const pattern of forbiddenPatterns) {
        if (pattern.test(combinedText)) {
          console.warn(`[AI FILTER] Rejected question ${idx + 1}: "${q.questionText}" - Requires external context`);
          return false;
        }
      }
      
      // Check user-provided constraint patterns (STRICT enforcement)
      for (const pattern of constraintPatterns) {
        if (pattern.test(combinedText)) {
          console.warn(`[AI FILTER] Rejected question ${idx + 1}: "${q.questionText}" - Violates user constraint: matches pattern "${pattern}"`);
          return false;
        }
      }
      
      return true;
    });
    
    if (filteredQuestions.length < parsed.length) {
      const filteredCount = parsed.length - filteredQuestions.length;
      console.warn(`[AI FILTER] Filtered out ${filteredCount} questions (${filteredCount} violated constraints or required external context)`);
    }
    
    if (filteredQuestions.length === 0) {
      throw new Error('All generated questions were filtered out because they require external curriculum context. Please try again with different parameters.');
    }
    
    // Validate each question has required fields
    const allowedCompetencyIds = new Set((competencies || []).map(c => Number(c.id)));
    const validatedQuestions = filteredQuestions.map((q, idx) => {
      if (!q.questionType || !q.questionText) {
        throw new Error(`Question ${idx + 1} is missing required fields (questionType, questionText)`);
      }
      // Cap at 3 and filter to only allowed competency IDs
      let competencyIds = Array.isArray(q.competencyIds) ? q.competencyIds : [];
      competencyIds = competencyIds
        .filter(id => id != null && allowedCompetencyIds.has(Number(id)))
        .slice(0, 3)
        .map(id => Number(id));
      
      // Set defaults and validate
      return {
        questionType: q.questionType,
        questionText: q.questionText || '',
        description: q.description || '',
        options: q.options || [],
        correctAnswer: q.correctAnswer !== undefined ? q.correctAnswer : null,
        correctAnswerIndices: q.correctAnswerIndices || (q.correctAnswer !== undefined ? [q.correctAnswer] : []),
        fillInBlanks: (q.fillInBlanks && Array.isArray(q.fillInBlanks) && q.fillInBlanks.length > 0) ? q.fillInBlanks : null,
        matchingPairs: (q.matchingPairs && Array.isArray(q.matchingPairs) && q.matchingPairs.length > 0) ? q.matchingPairs : null,
        questionMetadata: q.questionMetadata || null, // Preserve questionMetadata for Matching questions that use this format
        dokLevel: q.dokLevel || 1,
        standard: q.standard || standard || '',
        standardFocus: q.standardFocus || '',
        contentFocus: q.contentFocus || '',
        difficultyLevel: q.difficultyLevel || 200,
        expectedTimeSec: q.expectedTimeSec || 30,
        feedbackCorrect: q.feedbackCorrect || 'Correct!',
        feedbackIncorrect: q.feedbackIncorrect || 'Incorrect. Review the concept to improve your understanding.',
        competencyIds,
        timeSource: 'AI', // Mark as AI-generated
        lexile: (q.lexile != null && !isNaN(parseInt(q.lexile, 10)) && options.lexileMin != null && options.lexileMax != null)
          ? Math.min(options.lexileMax, Math.max(options.lexileMin, parseInt(q.lexile, 10)))
          : (options.lexileMin != null && options.lexileMax != null ? options.lexileMin : null)
      };
    });
    
    return validatedQuestions;
  } catch (error) {
    console.error('Error generating questions with AI:', error);
    
    if (error.message?.includes('API_KEY') || error.message?.includes('api key')) {
      throw new Error('Invalid or missing Gemini API key. Please check your GEMINI_API_KEY in the .env file');
    }
    
    if (error.message?.includes('not found') || error.message?.includes('404')) {
      throw new Error('Gemini model not available. Please check that your API key has access to Gemini models.');
    }
    
    throw new Error(`AI question generation failed: ${error.message}`);
  }
}

/**
 * Generate a personalized student archetype based on assessment performance
 * @param {Object} params - Archetype generation parameters
 * @param {Array} params.responses - Array of question responses with details
 * @param {Object} params.statistics - Overall statistics (accuracy, RIT score, etc.)
 * @param {string} params.subjectName - Subject name
 * @param {string} params.studentName - Student name
 * @param {string} params.gradeLevel - Student's grade level
 * @param {string} params.assessmentMode - Assessment mode (Standard/Adaptive)
 * @param {string} params.standardFocus - Standard focus of the assessment
 * @returns {Promise<{archetype: string, archetypeDescription: string}>}
 */
export async function generateStudentArchetype({ responses, statistics, subjectName, studentName, gradeLevel, assessmentMode, standardFocus }) {
  const apiKey = process.env.GEMINI_API_KEY;
  
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in environment variables');
  }

  if (!apiKey.trim()) {
    throw new Error('GEMINI_API_KEY is empty. Please add your Gemini API key to the .env file');
  }

  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    
    // Prepare response data for analysis
    const responseSummary = responses.map((r, idx) => ({
      questionNumber: r.questionNumber || idx + 1,
      isCorrect: r.isCorrect,
      difficulty: r.difficulty,
      questionType: r.questionType,
      questionText: r.questionText?.substring(0, 100) || 'N/A',
      aiGradingFeedback: r.aiGradingResult?.reason || null
    }));

    const prompt = `You are an expert educational psychologist and learning style analyst. Based on the student's assessment performance, create a personalized learning archetype that captures their unique approach to learning and problem-solving.

**Student Name:** ${studentName || 'Student'}
**Grade Level:** ${gradeLevel || 'Unknown'}
**Subject:** ${subjectName || 'General'}
**Assessment Mode:** ${assessmentMode || 'Standard'}
**Standard Focus:** ${standardFocus || 'General'}

**Overall Statistics:**
- Total Questions: ${statistics.totalQuestions}
- Correct Answers: ${statistics.correctAnswers}
- Incorrect Answers: ${statistics.incorrectAnswers}
- Accuracy: ${statistics.accuracy}%
- Current Growth Metric (RIT) Score: ${statistics.currentRIT}
- Previous Growth Metric (RIT) Score: ${statistics.previousRIT || 'N/A'}
${statistics.previousRIT ? `- Score Change: ${statistics.currentRIT - statistics.previousRIT > 0 ? '+' : ''}${statistics.currentRIT - statistics.previousRIT} points` : ''}

**Question-by-Question Performance:**
${JSON.stringify(responseSummary.slice(0, 15), null, 2)}
${responseSummary.length > 15 ? `... and ${responseSummary.length - 15} more questions` : ''}

**Your Task:**
Analyze the student's performance patterns and create a personalized archetype with:
1. A memorable archetype name (3-5 words) that reflects their learning style and performance
2. A brief description (1 short sentence) that captures what this archetype means

**Archetype Examples:**
- "The Analytical Navigator" - You methodically chart your learning journey.
- "The Creative Explorer" - You discover knowledge through imaginative thinking.
- "The Resilient Achiever" - You persistently overcome academic challenges.
- "The Curious Investigator" - You dive deep into understanding concepts.
- "The Strategic Thinker" - You approach problems with careful planning.
- "The Empowered Learner" - You confidently master new skills.
- "The Inclusive Collaborator" - You thrive when connecting ideas together.
- "The Tech-Savvy Innovator" - You leverage technology for learning success.

**Guidelines:**
- Archetype name should be 3-5 words, starting with "The"
- Use evocative, positive language (e.g., Navigator, Explorer, Innovator, Investigator, Achiever)
- Consider: accuracy patterns, difficulty preferences, question type performance, improvement trends
- Description should be 1 short sentence (max 10 words)
- Description should explain what this archetype DOES or HOW they learn
- Be encouraging and highlight their unique strengths

**Response Format:**
You MUST respond with ONLY a valid JSON object in this exact format:
{
  "archetype": "The [Descriptive] [Noun]",
  "archetypeDescription": "Brief description of what this archetype does."
}

**Example Response:**
{
  "archetype": "The Inclusive Navigator",
  "archetypeDescription": "You model engaging instruction."
}

Now analyze the performance data and provide your JSON response:`;

    // Try gemini-2.5-flash-lite first, then fallback to other models
    let model;
    let result;
    let response;
    let text;
    
    try {
      model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash-lite' });
      result = await model.generateContent(prompt);
      response = await result.response;
      text = response.text();
    } catch (flashLiteError) {
      if (flashLiteError.message?.includes('not found') || flashLiteError.message?.includes('404')) {
        console.log('gemini-2.5-flash-lite not available, trying gemini-1.5-pro...');
        try {
          model = genAI.getGenerativeModel({ model: 'gemini-1.5-pro' });
          result = await model.generateContent(prompt);
          response = await result.response;
          text = response.text();
        } catch (proError) {
          if (proError.message?.includes('not found') || proError.message?.includes('404')) {
            console.log('gemini-1.5-pro not available, trying gemini-1.5-flash...');
            try {
              model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });
              result = await model.generateContent(prompt);
              response = await result.response;
              text = response.text();
            } catch (flashError) {
              throw new Error('None of the Gemini models are available. Please check your API key and model access.');
            }
          } else {
            throw proError;
          }
        }
      } else {
        throw flashLiteError;
      }
    }

    // Parse the JSON response
    let jsonText = text.trim();
    
    // Remove markdown code blocks if present
    jsonText = jsonText.replace(/```json\n?/g, '').replace(/```\n?/g, '');
    
    // Try to extract JSON object if there's extra text
    const jsonMatch = jsonText.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      jsonText = jsonMatch[0];
    }
    
    const parsed = JSON.parse(jsonText);
    
    // Validate structure
    if (typeof parsed.archetype !== 'string' || !parsed.archetype.trim()) {
      throw new Error('Invalid or missing "archetype" field');
    }
    
    if (typeof parsed.archetypeDescription !== 'string' || !parsed.archetypeDescription.trim()) {
      throw new Error('Invalid or missing "archetypeDescription" field');
    }
    
    return {
      archetype: parsed.archetype.trim(),
      archetypeDescription: parsed.archetypeDescription.trim()
    };
  } catch (error) {
    console.error('Error generating student archetype:', error);
    
    // Fallback archetypes based on accuracy
    const accuracy = statistics.accuracy || 0;
    
    if (accuracy >= 85) {
      return {
        archetype: 'The Master Achiever',
        archetypeDescription: 'You excel in mastering challenging concepts.'
      };
    } else if (accuracy >= 70) {
      return {
        archetype: 'The Capable Navigator',
        archetypeDescription: 'You confidently guide your learning journey.'
      };
    } else if (accuracy >= 50) {
      return {
        archetype: 'The Growing Explorer',
        archetypeDescription: 'You actively seek knowledge and improvement.'
      };
    } else {
      return {
        archetype: 'The Determined Learner',
        archetypeDescription: 'You persistently work toward academic growth.'
      };
    }
  }
}

/**
 * Generate a 1-2 sentence summary for the competency bar chart (comparison or single view).
 * @param {Object} params
 * @param {'schools'|'grades'|'single'} params.mode - Comparison mode
 * @param {string} params.entityAName - First entity name (e.g. school name or "Grade 1")
 * @param {string} [params.entityBName] - Second entity name (for comparison)
 * @param {Array<{code: string, name: string, pctA: number, pctB?: number}>} params.competencies - Competency code, name, and scores (pctA, pctB for comparison; only pctA for single)
 * @returns {Promise<string>} - 1-2 sentences
 */
export async function generateCompetencyChartSummary({ mode, entityAName, entityBName, competencies }) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey?.trim() || !competencies?.length) {
    return '';
  }

  const dataLines = competencies.slice(0, 30).map(c => {
    const name = (c.name && c.name !== c.code) ? c.name : (c.code || '');
    if (mode === 'single') return `- ${name}: ${c.pctA}%`;
    return `- ${name}: ${entityAName} ${c.pctA}%, ${entityBName} ${c.pctB}%`;
  }).join('\n');

  const twoEntities = !!entityBName;
  const prompt = twoEntities
    ? `You are an assessment report assistant. Write a SHORT summary for a competency comparison report. Use exactly 2 bullet points, one per school.

DATA — use these EXACT names (real school or grade names):
School 1: "${entityAName}"
School 2: "${entityBName}"

Competency scores (competency name and % proficient):
${dataLines}

RULES:
- Output exactly 2 bullet points. Format: "• [School name]: [1 short sentence for that school]"
- First bullet: "${entityAName}" — mention their strengths (competencies where they lead or score high) and/or where they need to focus (below 50% or lagging). Use competency names, not codes.
- Second bullet: "${entityBName}" — same: strengths and/or where to focus. Use competency names, not codes.
- Never use "Entity A", "Entity B", "School A", or "School B". Use only "${entityAName}" and "${entityBName}".
- When mentioning competencies use their full descriptive name only (e.g. "Capitalization, punctuation, and spelling"). No codes like CCSS.ELA.CCR.L.2.
- Do NOT use asterisks (*) or any markdown. Write plain text only.
- Keep each bullet to one short sentence. Output ONLY the 2 bullet lines, nothing else.`
    : `You are an assessment report assistant. Write a SHORT summary (1-2 sentences) for a SCHOOL or overall competency report (not for an individual student).

DATA — this is the school/entity name. Use it in your summary:
"${entityAName}"

Competency scores (competency name and % proficient):
${dataLines}

RULES:
- This summary is for a school or overall view. Do NOT say "the student", "students", or "the learner". Always refer to the entity by its name: "${entityAName}" (e.g. "Ajyal International demonstrates..." or "Overall, the data shows...").
- When mentioning competencies, use their full descriptive NAME only. Do NOT use codes like CCSS.ELA.CCR.L.2.
- Say where ${entityAName} needs to focus (below 50%) and optionally note strengths. Keep to 1-2 sentences.
- Do NOT use asterisks or markdown. Plain text only.
- Output ONLY the summary text, nothing else.`;


  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    let model;
    let result;
    let response;
    let text;
    try {
      model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash-lite' });
      result = await model.generateContent(prompt);
      response = await result.response;
      text = response.text();
    } catch (e) {
      if (e.message?.includes('not found') || e.message?.includes('404')) {
        try {
          model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });
          result = await model.generateContent(prompt);
          response = await result.response;
          text = response.text();
        } catch (e2) {
          return '';
        }
      } else {
        throw e;
      }
    }
    let out = (text || '').trim().replace(/^["']|["']$/g, '');
    out = out.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/\*([^*]+)\*/g, '$1');
    if (!twoEntities) {
      out = out.replace(/\n/g, ' ').trim();
      out = out.replace(/\bthe student\b/gi, entityAName);
    }
    return out || '';
  } catch (err) {
    console.error('Error generating competency chart summary:', err);
    return '';
  }
}

const DOK_LEVEL_NAMES = {
  1: 'Recall',
  2: 'Skill/Concept',
  3: 'Strategic Thinking',
  4: 'Extended Thinking'
};

/**
 * Generate a short summary for the DOK comparison/single report (school or overall, not student).
 * @param {Object} params
 * @param {'schools'|'single'} params.mode
 * @param {string} params.entityAName
 * @param {string} [params.entityBName]
 * @param {Array<{level: number, name: string, pctA: number, pctB?: number}>} params.dokLevels
 * @returns {Promise<string>}
 */
export async function generateDokChartSummary({ mode, entityAName, entityBName, dokLevels }) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey?.trim() || !dokLevels?.length) {
    return '';
  }

  const dataLines = dokLevels.map(d => {
    const name = d.name || DOK_LEVEL_NAMES[d.level] || `DOK ${d.level}`;
    if (mode === 'single') return `- ${name}: ${d.pctA}%`;
    return `- ${name}: ${entityAName} ${d.pctA}%, ${entityBName} ${d.pctB}%`;
  }).join('\n');

  const twoEntities = !!entityBName;
  const prompt = twoEntities
    ? `You are an assessment report assistant. Write a SHORT summary for a DOK (Depth of Knowledge) comparison report between two schools. Use exactly 2 bullet points, one per school, OR one shared insight if both show the same pattern.

DATA — use these EXACT names (real school names):
School 1: "${entityAName}"
School 2: "${entityBName}"

DOK performance (% correct): DOK 1 = Recall, DOK 2 = Skill/Concept, DOK 3 = Strategic Thinking, DOK 4 = Extended Thinking.
${dataLines}

RULES:
- Output exactly 2 bullet points. Format: "• [School name]: [1 short sentence]" OR one sentence for both if pattern is similar (e.g. "Both schools show strong Recall, weak at Strategic & Extended Thinking. DOK 3 and 4 are priority areas for both.").
- Mention DOK levels by name (Recall, Skill/Concept, Strategic Thinking, Extended Thinking). Do NOT use "DOK 1" etc. in the summary unless needed.
- Never use "Entity A", "School A", "School B". Use only "${entityAName}" and "${entityBName}".
- Do NOT use asterisks or markdown. Plain text only.
- Keep each bullet to one short sentence. Output ONLY the summary lines, nothing else.`
    : `You are an assessment report assistant. Write a SHORT summary (1-2 sentences) for a SCHOOL or overall DOK report (not for an individual student).

DATA — this is the school/entity name. Use it in your summary:
"${entityAName}"

DOK performance (% correct): DOK 1 = Recall, DOK 2 = Skill/Concept, DOK 3 = Strategic Thinking, DOK 4 = Extended Thinking.
${dataLines}

RULES:
- This summary is for a school or overall view. Do NOT say "the student", "students", or "the learner". Refer to the entity by name: "${entityAName}" (e.g. "Ajyal International shows..." or "Overall, the data shows...").
- Mention DOK levels by name (Recall, Skill/Concept, Strategic Thinking, Extended Thinking). Say where they are strong and where to focus (e.g. DOK 3 & 4 low → add strategic thinking tasks).
- Do NOT use asterisks or markdown. Plain text only.
- Output ONLY the summary text, nothing else.`;

  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    let model;
    let result;
    let response;
    let text;
    try {
      model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash-lite' });
      result = await model.generateContent(prompt);
      response = await result.response;
      text = response.text();
    } catch (e) {
      if (e.message?.includes('not found') || e.message?.includes('404')) {
        try {
          model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });
          result = await model.generateContent(prompt);
          response = await result.response;
          text = response.text();
        } catch (e2) {
          return '';
        }
      } else {
        throw e;
      }
    }
    let out = (text || '').trim().replace(/^["']|["']$/g, '');
    out = out.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/\*([^*]+)\*/g, '$1');
    if (!twoEntities) {
      out = out.replace(/\n/g, ' ').trim();
      out = out.replace(/\bthe student\b/gi, entityAName);
    }
    return out || '';
  } catch (err) {
    console.error('Error generating DOK chart summary:', err);
    return '';
  }
}

/**
 * Generate a short summary for the Lexile distribution report (school or overall, not student).
 * @param {Object} params
 * @param {'schools'|'single'} params.mode
 * @param {string} params.entityAName
 * @param {string} [params.entityBName]
 * @param {Object} [params.single] - { median, p25, p75, atBenchmarkPct, benchmarkMin, benchmarkMax }
 * @param {Array<{ schoolName, n, median, p25, p75, atBenchmarkPct }>} [params.schools]
 * @param {number} [params.benchmarkMin]
 * @param {number} [params.benchmarkMax]
 * @returns {Promise<string>}
 */
export async function generateLexileChartSummary({ mode, entityAName, entityBName, single, schools, benchmarkMin, benchmarkMax }) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey?.trim()) return '';

  const benchStr = (benchmarkMin != null && benchmarkMax != null) ? ` (Grade benchmark: ${benchmarkMin}–${benchmarkMax}L)` : '';

  const twoEntities = !!entityBName && Array.isArray(schools) && schools.length >= 2;
  const prompt = twoEntities
    ? `You are an assessment report assistant. Write a SHORT summary for a Lexile distribution comparison between two schools. Use 1-2 sentences. Use the EXACT school names given.

DATA:
School 1: "${entityAName}" — n=${schools[0].n}, Median ${schools[0].median}L, 25th %ile ${schools[0].p25}L, 75th %ile ${schools[0].p75}L, At benchmark: ${schools[0].atBenchmarkPct}%
School 2: "${entityBName}" — n=${schools[1].n}, Median ${schools[1].median}L, 25th %ile ${schools[1].p25}L, 75th %ile ${schools[1].p75}L, At benchmark: ${schools[1].atBenchmarkPct}%
${benchStr ? `Grade benchmark range: ${benchmarkMin}–${benchmarkMax}L` : ''}

RULES:
- Use only "${entityAName}" and "${entityBName}". No "School A/B".
- Compare median Lexile and at-benchmark %. If one school is below benchmark, suggest prioritising text-levelled materials (e.g. 750–830L).
- Do NOT use asterisks or markdown. Plain text only. Output ONLY the summary.`
    : single
      ? `You are an assessment report assistant. Write a SHORT summary (1-2 sentences) for a SCHOOL or overall Lexile distribution report (not for a student).

DATA — entity: "${entityAName}"
Median Lexile: ${single.median}L, 25th percentile: ${single.p25}L, 75th percentile: ${single.p75}L${single.atBenchmarkPct != null ? `, At benchmark: ${single.atBenchmarkPct}%` : ''}${benchStr ? `. Grade benchmark: ${benchmarkMin}–${benchmarkMax}L` : ''}

RULES:
- Refer to the entity by name ("${entityAName}" or "Overall"). Do NOT say "the student" or "students".
- Say whether median is at/above or below benchmark if benchmark is given. Optionally suggest text-levelled interventions for lower percentiles.
- Do NOT use asterisks or markdown. Plain text only. Output ONLY the summary.`
      : '';

  if (!prompt) return '';

  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    let model;
    let result;
    let response;
    let text;
    try {
      model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash-lite' });
      result = await model.generateContent(prompt);
      response = await result.response;
      text = response.text();
    } catch (e) {
      if (e.message?.includes('not found') || e.message?.includes('404')) {
        try {
          model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });
          result = await model.generateContent(prompt);
          response = await result.response;
          text = response.text();
        } catch (e2) {
          return '';
        }
      } else {
        throw e;
      }
    }
    let out = (text || '').trim().replace(/^["']|["']$/g, '');
    out = out.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/\*([^*]+)\*/g, '$1');
    out = out.replace(/\n/g, ' ').trim();
    out = out.replace(/\bthe student\b/gi, entityAName);
    return out || '';
  } catch (err) {
    console.error('Error generating Lexile chart summary:', err);
    return '';
  }
}

/**
 * Analyze a scanned PDF page image using Gemini Vision to extract student answers.
 * Detects filled bubbles (MCQ/TrueFalse/MultipleSelect/FillInBlank) and reads handwritten text.
 * @param {Object} params
 * @param {Buffer} params.imageBuffer - PNG image buffer of the rendered PDF page
 * @param {Array} params.questions - Array of question objects with questionNumber, questionType, options, questionMetadata
 * @returns {Promise<{answers: Object}>} - Map of questionNumber -> extracted answer data
 */
export async function analyzeScannedPdfPage({ imageBuffer, questions }) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    throw new Error('GEMINI_API_KEY is not configured');
  }

  const genAI = new GoogleGenerativeAI(apiKey);

  // Build question context for the prompt
  const questionDescriptions = questions.map(q => {
    const qNum = q.questionNumber;
    const qType = q.questionType || 'MCQ';
    let desc = `Q${qNum} (${qType})`;
    if (['MCQ', 'TrueFalse', 'MultipleSelect'].includes(qType)) {
      const opts = Array.isArray(q.options) && q.options.length > 0
        ? q.options
        : (qType === 'TrueFalse' ? ['True', 'False'] : ['A', 'B', 'C', 'D']);
      desc += `: Options are ${opts.map((o, i) => `${String.fromCharCode(65 + i)}. ${o}`).join(', ')}`;
      if (qType === 'MultipleSelect') desc += ' (multiple selections allowed)';
    } else if (qType === 'FillInBlank') {
      const blanks = q.questionMetadata?.blanks;
      if (Array.isArray(blanks) && blanks.length > 0) {
        const blankOpts = blanks.map((b, bi) => {
          const opts = Array.isArray(b.options) ? b.options : [];
          return `Blank ${bi + 1}: ${opts.map((o, i) => `${String.fromCharCode(65 + i)}. ${o}`).join(', ')}`;
        }).join('; ');
        desc += `: ${blankOpts}`;
      }
    } else if (qType === 'Matching') {
      desc += ': Look for letters written in matching boxes';
    } else if (['ShortAnswer', 'Essay', 'LongAnswer'].includes(qType)) {
      desc += ': Read the handwritten text in the answer box';
    }
    return desc;
  }).join('\n');

  const prompt = `You are analyzing a scanned exam sheet image. Extract the student's answers for each question visible on this page.

QUESTIONS ON THIS PAGE:
${questionDescriptions}

INSTRUCTIONS:
1. For multiple choice questions (MCQ, TrueFalse): Look at the circular bubbles next to each option. A FILLED (dark/inked) circle means selected. An EMPTY circle (just outline) means not selected. Return the LETTER (A, B, C, or D) of each selected option.
2. For MultipleSelect questions: Multiple bubbles may be filled. Return ALL selected option letters.
3. For TrueFalse questions: Options are A=True, B=False. Return whichever is filled.
4. For FillInBlank questions: Look at option bubbles OR handwritten text. If bubbles exist, return the selected letter. If text box, return the written text.
5. For ShortAnswer/Essay/LongAnswer: Read the handwritten text inside the answer box and transcribe it exactly as written.
6. For Matching questions: Read the letters written in the matching boxes for each left item.

CRITICAL RULES:
- Only mark a bubble as selected if it is clearly FILLED/DARK (has ink inside), not just outlined.
- Compare all bubbles in the same question before deciding which are filled.
- If you cannot determine an answer, use an empty array for selectedOptions or empty string for answerText.
- Be conservative: only mark selections you are confident about.

RESPOND WITH ONLY valid JSON in this exact format (no markdown, no explanation):
{
  "answers": {
    "1": { "selectedOptions": ["B", "D"] },
    "2": { "selectedOptions": ["A"] },
    "6": { "answerText": "small" },
    "8": { "answerText": "handwritten text here" },
    "12": { "matchingAnswers": ["A", "B", "C"] }
  }
}

For each question number:
- MCQ/TrueFalse/MultipleSelect/FillInBlank with bubbles: use "selectedOptions" with array of letters
- FillInBlank with text/ShortAnswer/Essay/LongAnswer: use "answerText" with transcribed text
- Matching: use "matchingAnswers" with array of letters for each left item in order

Only include questions that are VISIBLE on this page. If a question is not visible, do not include it.`;

  const imageBase64 = imageBuffer.toString('base64');

  const imagePart = {
    inlineData: {
      data: imageBase64,
      mimeType: 'image/png'
    }
  };

  const textPart = { text: prompt };

  // Try models with vision support
  const modelsToTry = ['gemini-2.5-flash-lite', 'gemini-1.5-pro', 'gemini-1.5-flash', 'gemini-2.0-flash'];
  let text = null;

  for (const modelName of modelsToTry) {
    try {
      const model = genAI.getGenerativeModel({ model: modelName });
      const result = await model.generateContent([textPart, imagePart]);
      const response = await result.response;
      text = response.text();
      if (text) break;
    } catch (e) {
      console.warn(`Gemini Vision model ${modelName} failed:`, e.message);
      if (!e.message?.includes('not found') && !e.message?.includes('404') && !e.message?.includes('not supported')) {
        // Non-model-availability error, might be rate limit etc - still try next model
        continue;
      }
    }
  }

  if (!text) {
    throw new Error('All Gemini Vision models failed. Check API key and model access.');
  }

  // Parse the JSON response
  let jsonText = (text || '').trim();
  jsonText = jsonText.replace(/```json\n?/g, '').replace(/```\n?/g, '');
  const objMatch = jsonText.match(/\{[\s\S]*\}/);
  if (objMatch) jsonText = objMatch[0];

  try {
    const parsed = JSON.parse(jsonText);
    return parsed;
  } catch (e) {
    console.error('Gemini Vision response parse error:', e);
    console.error('Raw response (first 500 chars):', (text || '').substring(0, 500));
    // Try to extract partial results
    const extracted = extractFirstJsonObject(jsonText);
    if (extracted && extracted !== jsonText) {
      try {
        return JSON.parse(extracted);
      } catch { /* fall through */ }
    }
    return { answers: {} };
  }
}
