/**
 * Rasch-Style Ability Calculator
 * Implements a practical Rasch/IRT-inspired student ability estimator
 * Uses a logistic model: P(correct) = exp(theta - b) / (1 + exp(theta - b))
 * 
 * This is a simplified implementation suitable for production use.
 * For full IRT, consider integrating with a specialized IRT library or microservice.
 */

/**
 * Convert difficulty level (100-350) to Rasch item difficulty parameter (b)
 * Normalizes the difficulty to a centered logit scale
 * @param {number} difficultyLevel - Question difficulty (100-350 range)
 * @returns {number} Item difficulty parameter (b) in logit scale
 */
function normalizeDifficultyToB(difficultyLevel) {
  if (difficultyLevel == null || isNaN(difficultyLevel)) {
    return 0; // Default to average difficulty
  }
  
  // Map 100-350 range to approximately -2 to +2 logit scale
  // Using linear transformation: b = (difficulty - 225) / 62.5
  // This centers 225 (midpoint) at 0, and maps 100->-2, 350->+2
  const DIFFICULTY_MIN = 100;
  const DIFFICULTY_MAX = 350;
  const DIFFICULTY_MID = 225;
  const LOGIT_RANGE = 4; // -2 to +2
  
  // Normalize to -2 to +2 range
  const normalized = ((difficultyLevel - DIFFICULTY_MID) / ((DIFFICULTY_MAX - DIFFICULTY_MIN) / LOGIT_RANGE));
  
  // Clamp to reasonable bounds
  return Math.max(-3, Math.min(3, normalized));
}

/**
 * Calculate probability of correct response using Rasch model
 * P(correct) = exp(theta - b) / (1 + exp(theta - b))
 * @param {number} theta - Student ability estimate
 * @param {number} b - Item difficulty parameter
 * @returns {number} Probability of correct response (0-1)
 */
function raschProbability(theta, b) {
  const diff = theta - b;
  
  // Prevent overflow: if diff is very large, probability approaches 1
  if (diff > 10) return 0.9999;
  if (diff < -10) return 0.0001;
  
  const expDiff = Math.exp(diff);
  return expDiff / (1 + expDiff);
}

/**
 * Calculate log-likelihood for a set of responses given theta
 * Used in maximum likelihood estimation
 * @param {number} theta - Student ability estimate
 * @param {Array} responses - Array of {is_correct, question_difficulty}
 * @returns {number} Log-likelihood
 */
function logLikelihood(theta, responses) {
  let logLik = 0;
  
  for (const response of responses) {
    const b = normalizeDifficultyToB(response.question_difficulty || response.difficulty_level);
    const p = raschProbability(theta, b);
    const isCorrect = response.is_correct === 1 || response.is_correct === true;
    
    // Log-likelihood: log(P) if correct, log(1-P) if incorrect
    logLik += isCorrect ? Math.log(Math.max(1e-10, p)) : Math.log(Math.max(1e-10, 1 - p));
  }
  
  return logLik;
}

/**
 * Calculate first derivative of log-likelihood (for Newton-Raphson)
 * @param {number} theta - Student ability estimate
 * @param {Array} responses - Array of {is_correct, question_difficulty}
 * @returns {number} First derivative
 */
function logLikelihoodDerivative(theta, responses) {
  let derivative = 0;
  
  for (const response of responses) {
    const b = normalizeDifficultyToB(response.question_difficulty || response.difficulty_level);
    const p = raschProbability(theta, b);
    const isCorrect = response.is_correct === 1 || response.is_correct === true;
    
    // First derivative: (isCorrect - p)
    derivative += (isCorrect ? 1 : 0) - p;
  }
  
  return derivative;
}

/**
 * Calculate second derivative of log-likelihood (for Newton-Raphson)
 * @param {number} theta - Student ability estimate
 * @param {Array} responses - Array of {is_correct, question_difficulty}
 * @returns {number} Second derivative (negative, so we use -derivative for Newton-Raphson)
 */
function logLikelihoodSecondDerivative(theta, responses) {
  let secondDerivative = 0;
  
  for (const response of responses) {
    const b = normalizeDifficultyToB(response.question_difficulty || response.difficulty_level);
    const p = raschProbability(theta, b);
    
    // Second derivative: -p * (1 - p)
    secondDerivative -= p * (1 - p);
  }
  
  return secondDerivative;
}

/**
 * Estimate student ability (theta) using Newton-Raphson method
 * Iteratively finds theta that maximizes log-likelihood
 * @param {Array} responses - Array of {is_correct, question_difficulty}
 * @param {Object} options - Configuration options
 * @returns {Object} {theta, iterations, converged}
 */
function estimateTheta(responses, options = {}) {
  if (!responses || responses.length === 0) {
    return { theta: 0, iterations: 0, converged: false };
  }
  
  const maxIterations = options.maxIterations || 50;
  const tolerance = options.tolerance || 1e-6;
  const initialTheta = options.initialTheta || 0;
  
  // Handle edge cases
  const correctCount = responses.filter(r => r.is_correct === 1 || r.is_correct === true).length;
  const totalCount = responses.length;
  
  // All correct: set theta to high value
  if (correctCount === totalCount) {
    return { theta: 2.0, iterations: 0, converged: true };
  }
  
  // All incorrect: set theta to low value
  if (correctCount === 0) {
    return { theta: -2.0, iterations: 0, converged: true };
  }
  
  // Use average difficulty as initial estimate
  const avgDifficulty = responses.reduce((sum, r) => {
    return sum + (r.question_difficulty || r.difficulty_level || 225);
  }, 0) / responses.length;
  
  let theta = normalizeDifficultyToB(avgDifficulty) + (correctCount / totalCount - 0.5) * 2;
  
  // Newton-Raphson iteration
  for (let i = 0; i < maxIterations; i++) {
    const firstDeriv = logLikelihoodDerivative(theta, responses);
    const secondDeriv = logLikelihoodSecondDerivative(theta, responses);
    
    // Avoid division by zero
    if (Math.abs(secondDeriv) < 1e-10) {
      break;
    }
    
    const newTheta = theta - firstDeriv / secondDeriv;
    const change = Math.abs(newTheta - theta);
    
    theta = newTheta;
    
    // Clamp theta to reasonable bounds
    theta = Math.max(-4, Math.min(4, theta));
    
    if (change < tolerance) {
      return { theta, iterations: i + 1, converged: true };
    }
  }
  
  return { theta, iterations: maxIterations, converged: false };
}

/**
 * Convert Rasch theta to scaled score (100-350 range, similar to RIT)
 * @param {number} theta - Rasch ability estimate
 * @returns {number} Scaled score (100-350)
 */
function thetaToScaledScore(theta) {
  if (theta == null || isNaN(theta)) {
    return null;
  }
  
  // Map theta (-4 to +4) to 100-350 range
  // Linear transformation: score = 225 + (theta * 31.25)
  const SCALE_MID = 225;
  const SCALE_FACTOR = 31.25;
  
  const scaled = SCALE_MID + (theta * SCALE_FACTOR);
  return Math.round(Math.max(100, Math.min(350, scaled)));
}

/**
 * Calculate Rasch ability estimate for an assessment
 * @param {Array} responses - Array of assessment responses
 * @returns {Object} {theta, scaledScore, converged, iterations}
 */
function calculateRaschAbility(responses) {
  if (!responses || responses.length === 0) {
    return {
      theta: null,
      scaledScore: null,
      converged: false,
      iterations: 0
    };
  }
  
  const estimation = estimateTheta(responses);
  const scaledScore = thetaToScaledScore(estimation.theta);
  
  return {
    theta: Math.round(estimation.theta * 10000) / 10000, // Round to 4 decimal places
    scaledScore,
    converged: estimation.converged,
    iterations: estimation.iterations
  };
}

export {
  normalizeDifficultyToB,
  raschProbability,
  estimateTheta,
  thetaToScaledScore,
  calculateRaschAbility
};
