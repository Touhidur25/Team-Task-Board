import { useEffect } from 'react';
import { supabase } from './lib/supabase';

export default function App() {
  useEffect(() => {
    supabase.from('boards').select('*').then(({ data, error }) => {
      console.log('data:', data, 'error:', error);
    });
  }, []);

  return <h1>Team Task Board</h1>;
}