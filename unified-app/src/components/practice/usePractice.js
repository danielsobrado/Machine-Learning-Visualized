import { loadPractice } from '../../data/practice/practiceIndex';
import { useLoaded } from './useLoaded';

export const usePractice = (lessonId) => useLoaded(loadPractice, lessonId);
