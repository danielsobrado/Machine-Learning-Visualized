import lessonLoaders from 'virtual:lesson-extras';
import { useLoaded } from './useLoaded';

const loadExtras = async (lessonId) => (await lessonLoaders[lessonId]?.())?.default ?? null;

// The situations and experiments of a lesson.
export const useLessonExtras = (lessonId) => useLoaded(loadExtras, lessonId);
