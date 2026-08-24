/**
 * supabase-init.js
 * Inicializa el cliente de Supabase (Auth, base de datos Postgres, Storage).
 * Sustituye SUPABASE_URL y SUPABASE_ANON_KEY por los valores de tu proyecto
 * (Project Settings → API en el panel de Supabase).
 */
const SUPABASE_URL = 'https://vmnmztadhyrittluclvg.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZtbm16dGFkaHlyaXR0bHVjbHZnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODc1NjU4ODEsImV4cCI6MjEwMzE0MTg4MX0.xXEpF7mwFUPF4zm83GFkDrNaVdJ4drldNTXwvc5BVGw';

window.sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
