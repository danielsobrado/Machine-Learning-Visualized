import { useEffect, useState } from 'react';
import { loadPractice } from '../../data/practice/practiceIndex';

// Returns undefined while loading and null when the lesson has no practice.
export function usePractice(lessonId) {
  const [loaded, setLoaded] = useState({});

  useEffect(() => {
    let active = true;
    loadPractice(lessonId)
      .then((practice) => { if (active) setLoaded({ lessonId, practice }); })
      .catch((error) => {
        console.error(`Practice for ${lessonId} failed to load`, error);
        if (active) setLoaded({ lessonId, practice: null });
      });
    return () => { active = false; };
  }, [lessonId]);

  return loaded.lessonId === lessonId ? loaded.practice : undefined;
}
