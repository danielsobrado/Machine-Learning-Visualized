import { useEffect, useState } from 'react';

// Returns undefined while loading and null when there is nothing to load.
export function useLoaded(load, lessonId) {
  const [loaded, setLoaded] = useState({});

  useEffect(() => {
    let active = true;
    load(lessonId)
      .then((value) => { if (active) setLoaded({ lessonId, value }); })
      .catch((error) => {
        console.error(`Content for ${lessonId} failed to load`, error);
        if (active) setLoaded({ lessonId, value: null });
      });
    return () => { active = false; };
  }, [load, lessonId]);

  return loaded.lessonId === lessonId ? loaded.value : undefined;
}
