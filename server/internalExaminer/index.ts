export { analyzeDocumentNlp } from './nlpEngine.ts';
export { detectGrammarAndSpelling, type InternalFinding } from './grammarEngine.ts';
export { analyzeVocabularyAndCohesion } from './vocabularyCohesionEngine.ts';
export { analyzeSemanticsAndTask } from './semanticLogicTaskEngine.ts';
export {
  INTERNAL_MODEL_VERSION,
  evaluateEssayWithInternalExaminer,
  generateLocalEssayVersion,
  generateLocalPersonalizedExercises,
} from './scoringAndFeedback.ts';
