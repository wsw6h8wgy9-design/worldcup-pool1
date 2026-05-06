'use client';
import React, { useState, useEffect, useMemo } from 'react';
import { Trophy, Lock, Check, X, AlertCircle, LogOut, Users, DollarSign, Calendar, ChevronRight } from 'lucide-react';
import { supabase } from '../lib/supabase';

const STAGE_NAMES = { group: 'Group Stage', r32: 'Round of 32', r16: 'Round of 16', qf: 'Quarterfinals', sf: 'Semifinals', final: 'Final' };
const STAGE_ORDER = ['r32', 'r16', 'qf', 'sf', 'final'];
const BRACKET_POINTS = { r32: 2, r16: 4, qf: 8, sf: 16, final: 32 };
const ENTRY_FEE = 200;
const ADMIN_FEE_RATE = 0.0485;

// Group stage scoring: 3 for exact, 1 for outcome
function scoreGroupPick(pick, result) {
  if (!result || !pick) return 0;
  if (pick.score_a === result.score_a && pick.score_b === result.score_b) return 3;
  const pickWin = pick.score_a > pick.score_b ? 'A' : pick.score_a < pick.score_b ? 'B' : 'D';
  const resWin = result.score_a > result.score_b ? 'A' : result.score_a < result.score_b ? 'B' : 'D';
  return pickWin === resWin ? 1 : 0;
}

// Determines who won a knockout match from result
function getWinner(match, result) {
  if (!result) return null;
  if (result.score_a > result.score_b) return match.team_a;
  if (result.score_b > result.score_a) return match.team_b;
  return null; // tie — shouldn't happen in knockouts but defensively returning null
}

// Has the bracket been "revealed"? (i.e. have R32 teams been filled in?)
function bracketReady(matches) {
  const r32 = matches.filter(m => m.stage === 'r32');
  if (r32.length === 0) return false;
  return r32.every(m => m.team_a !== 'TBD' && m.team_b !== 'TBD');
}

// Has the bracket been LOCKED? (first R32 match has kicked off)
function bracketLocked(matches) {
  const r32 = matches.filter(m => m.stage === 'r32');
  if (r32.length === 0) return false;
  const earliest = r32.reduce((min, m) => new Date(m.kickoff) < new Date(min.kickoff) ? m : min, r32[0]);
  return new Date(earliest.kickoff) <= new Date();
}

export default function App() {
  const [view, setView] = useState('home');
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [participants, setParticipants] = useState([]);
  const [picks, setPicks] = useState([]);
  const [bracketPicks, setBracketPicks] = useState([]);
  const [results, setResults] = useState([]);
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      if (session) handleAuthedUser(session.user);
      else setLoading(false);
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      if (session) handleAuthedUser(session.user);
      else { setProfile(null); setIsAdmin(false); }
    });
    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => { loadData(); }, [session]);

  async function handleAuthedUser(user) {
    const adminFlag = user.user_metadata?.role === 'admin';
    setIsAdmin(adminFlag);
    let { data } = await supabase.from('participants').select('*').eq('id', user.id).maybeSingle();
    if (!data && !adminFlag) {
      const name = user.user_metadata?.name || user.email.split('@')[0];
      const { data: created } = await supabase.from('participants').insert({
        id: user.id, name, email: user.email.toLowerCase(), paid: false,
      }).select().single();
      data = created;
    }
    setProfile(data);
    setLoading(false);
  }

  async function loadData() {
    const [{ data: parts }, { data: pks }, { data: bps }, { data: res }, { data: ms }] = await Promise.all([
      supabase.from('participants').select('*').order('name'),
      supabase.from('picks').select('*'),
      supabase.from('bracket_picks').select('*'),
      supabase.from('results').select('*'),
      supabase.from('matches').select('*').order('sort_order'),
    ]);
    setParticipants(parts || []);
    setPicks(pks || []);
    setBracketPicks(bps || []);
    setResults(res || []);
    setMatches(ms || []);
  }

  async function logout() {
    await supabase.auth.signOut();
    setView('home');
  }

  if (loading) return <div className="min-h-screen bg-white flex items-center justify-center text-slate-500 text-sm">Loading…</div>;

  return (
    <div className="min-h-screen bg-white text-slate-900" style={{ fontFamily: 'system-ui, -apple-system, sans-serif' }}>
      <Header view={view} setView={setView} session={session} profile={profile} isAdmin={isAdmin} logout={logout} matches={matches} />
      <main className="max-w-5xl mx-auto px-5 py-8">
        {view === 'home' && <Home setView={setView} session={session} profile={profile} participants={participants} results={results} matches={matches} />}
        {view === 'rules' && <Rules />}
        {view === 'signup' && !session && <Signup setView={setView} reload={loadData} />}
        {view === 'login' && !session && <Login setView={setView} />}
        {view === 'picks' && session && profile && <Picks profile={profile} picks={picks} matches={matches} reload={loadData} />}
        {view === 'bracket' && session && profile && <Bracket profile={profile} bracketPicks={bracketPicks} matches={matches} reload={loadData} />}
        {view === 'leaderboard' && <Leaderboard participants={participants} picks={picks} bracketPicks={bracketPicks} results={results} matches={matches} />}
        {view === 'admin' && isAdmin && <Admin participants={participants} picks={picks} bracketPicks={bracketPicks} results={results} matches={matches} reload={loadData} />}
      </main>
      <footer className="border-t border-slate-200 mt-16 py-6 text-center text-xs text-slate-500">
        2026 World Cup Pool · Private Group
      </footer>
    </div>
  );
}

function Header({ view, setView, session, profile, isAdmin, logout, matches }) {
  const showBracket = bracketReady(matches);
  const navItem = (key, label) => (
    <button onClick={() => setView(key)} className={`px-3 py-2 text-sm font-medium rounded-md transition-colors ${view === key ? 'bg-emerald-600 text-white' : 'text-slate-700 hover:bg-slate-100'}`}>
      {label}
    </button>
  );
  return (
    <header className="border-b border-slate-200 bg-white sticky top-0 z-20">
      <div className="max-w-5xl mx-auto px-5 py-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 bg-emerald-600 rounded-md flex items-center justify-center">
            <Trophy size={18} className="text-white" />
          </div>
          <div>
            <div className="text-base font-bold leading-tight">World Cup Pool 2026</div>
            <div className="text-xs text-slate-500">June 11 — July 19</div>
          </div>
        </div>
        {session && (
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-600 hidden sm:inline">{isAdmin ? 'Admin' : profile?.name || session.user.email}</span>
            <button onClick={logout} className="p-2 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100"><LogOut size={16} /></button>
          </div>
        )}
      </div>
      <nav className="border-t border-slate-100 bg-slate-50">
        <div className="max-w-5xl mx-auto px-3 py-2 flex flex-wrap gap-1 overflow-x-auto">
          {navItem('home', 'Home')}
          {navItem('rules', 'Rules')}
          {navItem('leaderboard', 'Leaderboard')}
          {!session && navItem('signup', 'Join')}
          {!session && navItem('login', 'Sign In')}
          {session && !isAdmin && navItem('picks', 'Group Stage')}
          {session && !isAdmin && showBracket && navItem('bracket', 'Bracket')}
          {isAdmin && navItem('admin', 'Admin')}
        </div>
      </nav>
    </header>
  );
}

function Home({ setView, session, profile, participants, results, matches }) {
  const count = participants.length;
  const paid = participants.filter(p => p.paid).length;
  const collected = paid * ENTRY_FEE;
  const prizePool = collected * (1 - ADMIN_FEE_RATE);
  const showBracket = bracketReady(matches);

  return (
    <div>
      <div className="mb-8">
        <h1 className="text-3xl font-bold mb-2">2026 FIFA World Cup Pool</h1>
        <p className="text-slate-600 leading-relaxed max-w-2xl">
          Predict every match, fill the bracket, climb the leaderboard.
        </p>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-8">
        <Stat icon={<Users size={16} />} label="Participants" value={count} sub={`${paid} paid`} />
        <Stat icon={<DollarSign size={16} />} label="Prize Pool" value={`$${Math.round(prizePool).toLocaleString()}`} sub={`from ${paid} entries`} />
        <Stat icon={<Calendar size={16} />} label="Results In" value={results.length} sub={`of ${matches.length} matches`} />
      </div>
      <div className="grid md:grid-cols-2 gap-6 mb-8">
        <div className="border border-slate-200 rounded-lg p-6">
          <h2 className="text-lg font-bold mb-3">{session && profile ? (profile.paid ? "You're In" : 'Almost There') : 'Get Started'}</h2>
          <p className="text-sm text-slate-600 mb-5 leading-relaxed">
            {session && profile
              ? (profile.paid
                  ? `You're paid up. ${showBracket ? 'Submit your knockout bracket before R32 kicks off.' : 'Update your group stage picks anytime before June 11.'}`
                  : "Fill out your picks now. Send your $200 entry to the Treasurer to lock in your spot on the leaderboard.")
              : "Register, fill out your picks, then send your $200 entry to lock in your leaderboard spot."}
          </p>
          <div className="flex flex-col sm:flex-row gap-2">
            <button onClick={() => setView(session ? (showBracket ? 'bracket' : 'picks') : 'signup')} className="bg-emerald-600 text-white px-5 py-2.5 text-sm font-semibold rounded-md hover:bg-emerald-700">
              {session ? (showBracket ? 'Fill Bracket' : 'Group Stage Picks') : 'Join the Pool'}
            </button>
            <button onClick={() => setView('rules')} className="border border-slate-300 text-slate-700 px-5 py-2.5 text-sm font-semibold rounded-md hover:bg-slate-50">Read Rules</button>
          </div>
        </div>
        <div className="border border-slate-200 rounded-lg p-6 bg-slate-50">
          <h2 className="text-lg font-bold mb-3">Prize Distribution</h2>
          <div className="space-y-1.5 text-sm">
            {[['1st Place', '50%'], ['2nd Place', '20%'], ['3rd Place', '10%'], ['4th Place', '5%'], ['5th Place', '5%'], ['Best Group Stage', '5%'], ['Top Knockout Round', '2.5%'], ['Last Place', '2.5%']].map(([k, v]) => (
              <div key={k} className="flex justify-between py-1 border-b border-slate-200 last:border-0">
                <span className="text-slate-700">{k}</span>
                <span className="font-bold text-emerald-700">{v}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function Stat({ icon, label, value, sub }) {
  return (
    <div className="border border-slate-200 rounded-lg p-4">
      <div className="flex items-center gap-1.5 text-xs text-slate-500 mb-2">{icon} {label}</div>
      <div className="text-2xl font-bold mb-0.5">{value}</div>
      <div className="text-xs text-slate-500">{sub}</div>
    </div>
  );
}

function Rules() {
  return (
    <div>
      <h1 className="text-2xl font-bold mb-6">Rules</h1>
      <div className="space-y-5 max-w-3xl">
        {[
          ['Entry', '$200 per participant. A 4.85% administrative fee covers platform costs, payment processing, and pool management. The remainder of each entry goes directly into the prize pool.'],
          ['Group Stage Scoring', 'Pick the score of every group stage match. 3 points for an exact score, 1 point for the correct outcome. Picks must be submitted before each match kicks off.'],
          ['Knockout Bracket', 'Once group stage ends, fill out your full bracket from R32 to the Final. Pick the winner of each knockout match. R32 = 2 pts, R16 = 4 pts, QF = 8 pts, SF = 16 pts, Final = 32 pts. Bracket locks when R32 begins — one shot, no edits.'],
          ['Tiebreakers', '(1) Group stage points. (2) Bracket points. (3) Earliest payment timestamp.'],
          ['Disputes', "FIFA's official result stands. Commissioner decisions are final."],
        ].map(([title, body]) => (
          <div key={title} className="border-l-4 border-emerald-600 pl-4 py-1">
            <div className="text-sm font-bold text-slate-900 mb-1">{title}</div>
            <div className="text-sm text-slate-700 leading-relaxed">{body}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Field({ label, value, onChange, type = 'text', hint }) {
  return (
    <div className="mb-4">
      <label className="block text-xs font-semibold text-slate-700 mb-1.5">{label}</label>
      <input type={type} value={value} onChange={e => onChange(e.target.value)} className="w-full border border-slate-300 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600" />
      {hint && <div className="text-xs text-slate-500 mt-1">{hint}</div>}
    </div>
  );
}

function Signup({ setView, reload }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError(''); setBusy(true);
    if (!name.trim() || !email.trim() || !password.trim()) { setError('All fields required.'); setBusy(false); return; }
    const { data, error: authErr } = await supabase.auth.signUp({
      email: email.trim(), password,
      options: { data: { name: name.trim() } }
    });
    if (authErr) { setError(authErr.message); setBusy(false); return; }
    if (!data.user) { setError('Sign up failed.'); setBusy(false); return; }
    await reload();
    setView('picks');
  }

  return (
    <div className="max-w-md">
      <h1 className="text-2xl font-bold mb-2">Register</h1>
      <p className="text-sm text-slate-600 mb-6 leading-relaxed">
        Reserve your spot. Fill out your group stage picks on the next page, then send your $200 entry via Venmo or Zelle to the Treasurer to lock in your leaderboard spot.
      </p>
      <Field label="Full Name" value={name} onChange={setName} />
      <Field label="Email" value={email} onChange={setEmail} type="email" />
      <Field label="Password" value={password} onChange={setPassword} type="password" hint="Min 6 characters." />
      {error && <div className="text-rose-600 text-sm mb-4 flex items-center gap-2"><AlertCircle size={14} />{error}</div>}
      <button onClick={submit} disabled={busy} className="bg-emerald-600 text-white px-6 py-2.5 text-sm font-semibold rounded-md hover:bg-emerald-700 disabled:opacity-50">
        {busy ? 'Registering…' : 'Register & Make Picks'}
      </button>
    </div>
  );
}

function Login({ setView }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError(''); setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) { setError(error.message); setBusy(false); return; }
    setView('home');
    setBusy(false);
  }

  return (
    <div className="max-w-md">
      <h1 className="text-2xl font-bold mb-6">Sign In</h1>
      <Field label="Email" value={email} onChange={setEmail} type="email" />
      <Field label="Password" value={password} onChange={setPassword} type="password" />
      {error && <div className="text-rose-600 text-sm mb-4 flex items-center gap-2"><AlertCircle size={14} />{error}</div>}
      <button onClick={submit} disabled={busy} className="bg-slate-900 text-white px-6 py-2.5 text-sm font-semibold rounded-md hover:bg-slate-800 disabled:opacity-50">
        {busy ? 'Signing in…' : 'Sign In'}
      </button>
    </div>
  );
}

// ============ GROUP STAGE PICKS (unchanged from before) ============
function Picks({ profile, picks, matches, reload }) {
  const groupMatches = matches.filter(m => m.stage === 'group');
  const myPicks = picks.filter(p => p.participant_id === profile.id);
  const initial = Object.fromEntries(myPicks.map(p => [p.match_id, p]));
  const [draft, setDraft] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');

  useEffect(() => {
    setDraft(Object.fromEntries(myPicks.map(p => [p.match_id, p])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [picks.length]);

  function setPick(matchId, field, value) {
    setDraft(d => ({ ...d, [matchId]: { ...d[matchId], [field]: value === '' ? undefined : parseInt(value) } }));
  }

  async function save() {
    setSaving(true); setSavedMsg('');
    const rows = [];
    for (const [matchId, pick] of Object.entries(draft)) {
      const m = groupMatches.find(x => x.id === matchId);
      if (!m) continue;
      if (new Date(m.kickoff) <= new Date()) continue;
      if (pick && pick.score_a !== undefined && pick.score_b !== undefined) {
        rows.push({ participant_id: profile.id, match_id: matchId, score_a: pick.score_a, score_b: pick.score_b });
      }
    }
    if (rows.length === 0) { setSavedMsg('Nothing to save'); setSaving(false); setTimeout(()=>setSavedMsg(''),2500); return; }
    const { error } = await supabase.from('picks').upsert(rows, { onConflict: 'participant_id,match_id' });
    if (error) setSavedMsg('Save failed: ' + error.message);
    else { setSavedMsg('Saved'); await reload(); }
    setSaving(false);
    setTimeout(() => setSavedMsg(''), 2500);
  }

  if (groupMatches.length === 0) {
    return <div className="text-sm text-slate-600">No group stage matches loaded yet.</div>;
  }

  // Group by date
  const byDate = {};
  for (const m of groupMatches) {
    const date = new Date(m.kickoff).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
    if (!byDate[date]) byDate[date] = [];
    byDate[date].push(m);
  }

  return (
    <div>
      {!profile.paid && (
        <div className="border-l-4 border-amber-500 bg-amber-50 p-4 rounded-r-md mb-6">
          <div className="flex items-start gap-3">
            <AlertCircle size={20} className="text-amber-600 mt-0.5 shrink-0" />
            <div className="text-sm text-slate-800 leading-relaxed">
              <strong>Send your $200 entry to lock in your spot.</strong> Make picks freely now — but you'll only appear on the leaderboard once the Commissioner confirms your payment via Venmo or Zelle.
            </div>
          </div>
        </div>
      )}
      <div className="flex items-center justify-between mb-6 pb-4 border-b border-slate-200">
        <div>
          <h1 className="text-xl font-bold">Group Stage Picks</h1>
          <div className="text-xs text-slate-500 flex items-center gap-2 mt-1">
            <span className={`inline-block w-2 h-2 rounded-full ${profile.paid ? 'bg-emerald-600' : 'bg-amber-500'}`}></span>
            {profile.paid ? 'Paid' : 'Awaiting Payment'} · {profile.name}
          </div>
        </div>
        <div className="flex items-center gap-3">
          {savedMsg && <span className="text-xs text-emerald-700 font-medium">{savedMsg}</span>}
          <button onClick={save} disabled={saving} className="bg-emerald-600 text-white px-4 py-2 text-sm font-semibold rounded-md hover:bg-emerald-700 disabled:opacity-50">
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
      {Object.entries(byDate).map(([date, dateMatches]) => (
        <div key={date} className="mb-8">
          <h2 className="text-base font-bold mb-3 text-slate-700">{date}</h2>
          <div className="space-y-2">
            {dateMatches.map(m => {
              const locked = new Date(m.kickoff) <= new Date();
              const p = draft[m.id] || {};
              return (
                <div key={m.id} className={`border rounded-lg p-3 ${locked ? 'bg-slate-50 border-slate-200' : 'bg-white border-slate-300'}`}>
                  <div className="flex items-center justify-between mb-2">
                    <div className="text-xs text-slate-500">{m.label}</div>
                    {locked && <span className="text-xs text-slate-500 flex items-center gap-1"><Lock size={11} /> Locked</span>}
                  </div>
                  <div className="grid grid-cols-[1fr_auto_auto_auto_1fr] items-center gap-2">
                    <div className="text-right font-semibold">{m.team_a}</div>
                    <input type="number" min="0" max="20" value={p.score_a ?? ''} onChange={e => setPick(m.id, 'score_a', e.target.value)} disabled={locked}
                      className="w-12 text-center text-lg font-bold border border-slate-300 rounded py-1 disabled:bg-slate-100 disabled:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-600" />
                    <div className="text-slate-400">–</div>
                    <input type="number" min="0" max="20" value={p.score_b ?? ''} onChange={e => setPick(m.id, 'score_b', e.target.value)} disabled={locked}
                      className="w-12 text-center text-lg font-bold border border-slate-300 rounded py-1 disabled:bg-slate-100 disabled:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-600" />
                    <div className="font-semibold">{m.team_b}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

// ============ KNOCKOUT BRACKET ============
function Bracket({ profile, bracketPicks, matches, reload }) {
  const ready = bracketReady(matches);
  const locked = bracketLocked(matches);
  const myPicks = bracketPicks.filter(p => p.participant_id === profile.id);
  const initial = Object.fromEntries(myPicks.map(p => [p.match_id, p.picked_team]));
  const [draft, setDraft] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');

  useEffect(() => {
    setDraft(Object.fromEntries(myPicks.map(p => [p.match_id, p.picked_team])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bracketPicks.length]);

  // Build the bracket structure: which match feeds into which
  // We assume match IDs are r32_01..r32_16, r16_01..r16_08, qf_01..qf_04, sf_01..sf_02, final
  // The pairing: r32_01+r32_02 → r16_01, r32_03+r32_04 → r16_02, etc.
  const bracketMatches = useMemo(() => {
    const r32 = matches.filter(m => m.stage === 'r32').sort((a, b) => a.sort_order - b.sort_order);
    const r16 = matches.filter(m => m.stage === 'r16').sort((a, b) => a.sort_order - b.sort_order);
    const qf = matches.filter(m => m.stage === 'qf').sort((a, b) => a.sort_order - b.sort_order);
    const sf = matches.filter(m => m.stage === 'sf').sort((a, b) => a.sort_order - b.sort_order);
    const fin = matches.filter(m => m.stage === 'final' && m.id === 'final');
    return { r32, r16, qf, sf, final: fin };
  }, [matches]);

  // Resolve teams for next round based on current draft
  const resolvedMatches = useMemo(() => {
    const result = {};
    // R32: teams come from the matches table directly
    bracketMatches.r32.forEach(m => {
      result[m.id] = { team_a: m.team_a, team_b: m.team_b };
    });
    // R16: pairs of R32 winners (1+2, 3+4, etc.)
    bracketMatches.r16.forEach((m, i) => {
      const r32a = bracketMatches.r32[i * 2];
      const r32b = bracketMatches.r32[i * 2 + 1];
      result[m.id] = {
        team_a: r32a ? (draft[r32a.id] || `Winner of ${r32a.label}`) : 'TBD',
        team_b: r32b ? (draft[r32b.id] || `Winner of ${r32b.label}`) : 'TBD',
      };
    });
    // QF: pairs of R16 winners
    bracketMatches.qf.forEach((m, i) => {
      const r16a = bracketMatches.r16[i * 2];
      const r16b = bracketMatches.r16[i * 2 + 1];
      result[m.id] = {
        team_a: r16a ? (draft[r16a.id] || `Winner of ${r16a.label}`) : 'TBD',
        team_b: r16b ? (draft[r16b.id] || `Winner of ${r16b.label}`) : 'TBD',
      };
    });
    // SF: pairs of QF winners
    bracketMatches.sf.forEach((m, i) => {
      const qfa = bracketMatches.qf[i * 2];
      const qfb = bracketMatches.qf[i * 2 + 1];
      result[m.id] = {
        team_a: qfa ? (draft[qfa.id] || `Winner of ${qfa.label}`) : 'TBD',
        team_b: qfb ? (draft[qfb.id] || `Winner of ${qfb.label}`) : 'TBD',
      };
    });
    // Final: pair of SF winners
    if (bracketMatches.final[0]) {
      const sfa = bracketMatches.sf[0];
      const sfb = bracketMatches.sf[1];
      result['final'] = {
        team_a: sfa ? (draft[sfa.id] || `Winner of ${sfa.label}`) : 'TBD',
        team_b: sfb ? (draft[sfb.id] || `Winner of ${sfb.label}`) : 'TBD',
      };
    }
    return result;
  }, [draft, bracketMatches]);

  function pickWinner(matchId, team) {
    if (locked) return;
    setDraft(d => {
      const updated = { ...d, [matchId]: team };
      // Cascade: if changing this pick changes a downstream slot, clear that downstream pick if it's now invalid
      // (For simplicity we don't aggressively clear — user can just re-pick if needed)
      return updated;
    });
  }

  async function save() {
    setSaving(true); setSavedMsg('');
    if (locked) { setSavedMsg('Bracket is locked'); setSaving(false); return; }
    const rows = [];
    for (const [matchId, picked_team] of Object.entries(draft)) {
      if (picked_team) rows.push({ participant_id: profile.id, match_id: matchId, picked_team });
    }
    if (rows.length === 0) { setSavedMsg('Nothing to save'); setSaving(false); setTimeout(()=>setSavedMsg(''),2500); return; }
    const { error } = await supabase.from('bracket_picks').upsert(rows, { onConflict: 'participant_id,match_id' });
    if (error) setSavedMsg('Save failed: ' + error.message);
    else { setSavedMsg('Saved'); await reload(); }
    setSaving(false);
    setTimeout(() => setSavedMsg(''), 2500);
  }

  if (!ready) {
    return (
      <div className="max-w-2xl">
        <div className="border-l-4 border-slate-400 bg-slate-50 p-5 rounded-r-md">
          <div className="text-sm text-slate-700 leading-relaxed">
            The knockout bracket will unlock after the group stage finishes (June 27). Come back then to fill out your full bracket from R32 to the Final.
          </div>
        </div>
      </div>
    );
  }

  function MatchSlot({ matchId, label }) {
    const m = matches.find(x => x.id === matchId);
    if (!m) return null;
    const resolved = resolvedMatches[matchId] || {};
    const picked = draft[matchId];
    const teamA = resolved.team_a;
    const teamB = resolved.team_b;
    const pointsForMatch = BRACKET_POINTS[m.stage];
    const pickable = teamA && teamB && !teamA.startsWith('Winner of') && !teamB.startsWith('Winner of') && teamA !== 'TBD' && teamB !== 'TBD';
    return (
      <div className="border border-slate-300 rounded-md bg-white shrink-0" style={{ width: 200 }}>
        <div className="text-[10px] text-slate-500 px-2 pt-1.5 flex items-center justify-between">
          <span>{label}</span>
          <span className="text-emerald-700 font-semibold">{pointsForMatch}pt</span>
        </div>
        {[teamA, teamB].map((team, i) => {
          const isPicked = picked === team;
          return (
            <button
              key={i}
              onClick={() => pickable && pickWinner(matchId, team)}
              disabled={!pickable || locked}
              className={`w-full text-left px-2 py-1.5 text-xs font-semibold border-t border-slate-200 transition-colors ${
                isPicked ? 'bg-emerald-600 text-white' : pickable ? 'hover:bg-emerald-50' : 'text-slate-400'
              } ${locked && !isPicked ? 'opacity-60' : ''}`}
            >
              {team || 'TBD'}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div>
      {locked ? (
        <div className="border-l-4 border-rose-500 bg-rose-50 p-4 rounded-r-md mb-6">
          <div className="flex items-start gap-3">
            <Lock size={20} className="text-rose-600 mt-0.5 shrink-0" />
            <div className="text-sm text-slate-800 leading-relaxed">
              <strong>Bracket is locked.</strong> R32 has begun — no more bracket edits.
            </div>
          </div>
        </div>
      ) : (
        <div className="border-l-4 border-amber-500 bg-amber-50 p-4 rounded-r-md mb-6">
          <div className="flex items-start gap-3">
            <AlertCircle size={20} className="text-amber-600 mt-0.5 shrink-0" />
            <div className="text-sm text-slate-800 leading-relaxed">
              <strong>Pick the winner of every knockout match.</strong> Your picks cascade — choose a team in R32 and they'll appear in your R16 slot. Bracket locks at R32 kickoff. One shot, no edits.
            </div>
          </div>
        </div>
      )}
      <div className="flex items-center justify-between mb-6 pb-4 border-b border-slate-200">
        <h1 className="text-xl font-bold">Knockout Bracket</h1>
        <div className="flex items-center gap-3">
          {savedMsg && <span className="text-xs text-emerald-700 font-medium">{savedMsg}</span>}
          {!locked && (
            <button onClick={save} disabled={saving} className="bg-emerald-600 text-white px-4 py-2 text-sm font-semibold rounded-md hover:bg-emerald-700 disabled:opacity-50">
              {saving ? 'Saving…' : 'Save Bracket'}
            </button>
          )}
        </div>
      </div>

      {/* Horizontal scrolling bracket */}
      <div className="overflow-x-auto pb-4">
        <div className="flex gap-4 items-start" style={{ minWidth: 1400 }}>
          {/* R32 column */}
          <div className="flex flex-col gap-2">
            <div className="text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">Round of 32</div>
            {bracketMatches.r32.map((m, i) => (
              <MatchSlot key={m.id} matchId={m.id} label={`R32 #${i+1}`} />
            ))}
          </div>
          {/* R16 column */}
          <div className="flex flex-col gap-12 pt-8">
            <div className="text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">Round of 16</div>
            {bracketMatches.r16.map((m, i) => (
              <MatchSlot key={m.id} matchId={m.id} label={`R16 #${i+1}`} />
            ))}
          </div>
          {/* QF column */}
          <div className="flex flex-col gap-32 pt-24">
            <div className="text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">Quarterfinals</div>
            {bracketMatches.qf.map((m, i) => (
              <MatchSlot key={m.id} matchId={m.id} label={`QF #${i+1}`} />
            ))}
          </div>
          {/* SF column */}
          <div className="flex flex-col gap-72 pt-56">
            <div className="text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">Semifinals</div>
            {bracketMatches.sf.map((m, i) => (
              <MatchSlot key={m.id} matchId={m.id} label={`SF #${i+1}`} />
            ))}
          </div>
          {/* Final column */}
          <div className="flex flex-col pt-96">
            <div className="text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">Final</div>
            {bracketMatches.final.map(m => (
              <MatchSlot key={m.id} matchId={m.id} label="FINAL" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ============ LEADERBOARD ============
function Leaderboard({ participants, picks, bracketPicks, results, matches }) {
  const resultMap = Object.fromEntries(results.map(r => [r.match_id, r]));
  const matchMap = Object.fromEntries(matches.map(m => [m.id, m]));

  const rows = participants.filter(p => p.paid).map(p => {
    const userGroupPicks = picks.filter(pk => pk.participant_id === p.id);
    const userBracketPicks = bracketPicks.filter(bp => bp.participant_id === p.id);

    let groupPts = 0;
    for (const pk of userGroupPicks) {
      const r = resultMap[pk.match_id];
      if (r) groupPts += scoreGroupPick(pk, r);
    }

    let bracketPts = 0;
    const bracketByStage = { r32: 0, r16: 0, qf: 0, sf: 0, final: 0 };
    for (const bp of userBracketPicks) {
      const m = matchMap[bp.match_id];
      const r = resultMap[bp.match_id];
      if (m && r) {
        const winner = getWinner(m, r);
        if (winner && bp.picked_team === winner) {
          const pts = BRACKET_POINTS[m.stage];
          bracketPts += pts;
          bracketByStage[m.stage] += pts;
        }
      }
    }

    return { ...p, groupPts, bracketPts, bracketByStage, total: groupPts + bracketPts };
  }).sort((a, b) => b.total - a.total);

  return (
    <div>
      <h1 className="text-2xl font-bold mb-6">Leaderboard</h1>
      {rows.length === 0 ? (
        <div className="text-slate-500 italic text-sm">No paid participants yet.</div>
      ) : (
        <div className="border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="text-left px-3 py-2.5 font-semibold text-slate-600 text-xs uppercase tracking-wide">#</th>
                <th className="text-left px-3 py-2.5 font-semibold text-slate-600 text-xs uppercase tracking-wide">Player</th>
                <th className="text-right px-2 py-2.5 font-semibold text-slate-600 text-xs uppercase tracking-wide">Group</th>
                <th className="text-right px-2 py-2.5 font-semibold text-slate-600 text-xs uppercase tracking-wide">Bracket</th>
                <th className="text-right px-3 py-2.5 font-semibold text-emerald-700 text-xs uppercase tracking-wide bg-emerald-50">Total</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.id} className={`border-b border-slate-100 last:border-0 ${i === 0 ? 'bg-amber-50' : ''}`}>
                  <td className="px-3 py-2.5 font-bold">
                    {i === 0 ? <Trophy size={14} className="inline text-amber-600 mr-1" /> : null}
                    {i + 1}
                  </td>
                  <td className="px-3 py-2.5 font-semibold">{r.name}</td>
                  <td className="px-2 py-2.5 text-right text-slate-600">{r.groupPts}</td>
                  <td className="px-2 py-2.5 text-right text-slate-600">{r.bracketPts}</td>
                  <td className="px-3 py-2.5 text-right font-bold text-emerald-700 bg-emerald-50">{r.total}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ============ ADMIN ============
function Admin({ participants, picks, bracketPicks, results, matches, reload }) {
  const [tab, setTab] = useState('participants');
  return (
    <div>
      <h1 className="text-2xl font-bold mb-6">Admin</h1>
      <div className="flex gap-1 mb-5 border-b border-slate-200">
        {[['participants', 'Participants'], ['results', 'Results'], ['summary', 'Summary']].map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={`px-4 py-2 text-sm font-semibold border-b-2 -mb-px ${tab === k ? 'border-emerald-600 text-emerald-700' : 'border-transparent text-slate-600 hover:text-slate-900'}`}>{l}</button>
        ))}
      </div>
      {tab === 'participants' && <AdminParticipants participants={participants} reload={reload} />}
      {tab === 'results' && <AdminResults results={results} matches={matches} reload={reload} />}
      {tab === 'summary' && <AdminSummary participants={participants} picks={picks} bracketPicks={bracketPicks} results={results} matches={matches} />}
    </div>
  );
}

function AdminParticipants({ participants, reload }) {
  async function togglePaid(p) {
    const updated = { paid: !p.paid, paid_at: !p.paid ? new Date().toISOString() : null };
    const { error } = await supabase.from('participants').update(updated).eq('id', p.id);
    if (error) { alert('Error: ' + error.message); return; }
    await reload();
  }
  if (participants.length === 0) return <div className="text-slate-500 italic text-sm">No participants yet.</div>;
  return (
    <div className="border border-slate-200 rounded-lg overflow-x-auto">
      <table className="w-full text-sm">
        <thead className="bg-slate-50 border-b border-slate-200">
          <tr>
            <th className="text-left px-3 py-2.5 font-semibold text-slate-600 text-xs uppercase">Name</th>
            <th className="text-left px-3 py-2.5 font-semibold text-slate-600 text-xs uppercase">Email</th>
            <th className="text-left px-3 py-2.5 font-semibold text-slate-600 text-xs uppercase">Joined</th>
            <th className="text-center px-3 py-2.5 font-semibold text-slate-600 text-xs uppercase">Status</th>
            <th className="text-right px-3 py-2.5"></th>
          </tr>
        </thead>
        <tbody>
          {participants.map(p => (
            <tr key={p.id} className="border-b border-slate-100 last:border-0">
              <td className="px-3 py-2.5 font-semibold">{p.name}</td>
              <td className="px-3 py-2.5 text-slate-600">{p.email}</td>
              <td className="px-3 py-2.5 text-slate-500 text-xs">{new Date(p.created_at).toLocaleDateString()}</td>
              <td className="px-3 py-2.5 text-center">
                {p.paid
                  ? <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-xs font-semibold"><Check size={12} /> Paid</span>
                  : <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-xs font-semibold"><X size={12} /> Unpaid</span>}
              </td>
              <td className="px-3 py-2.5 text-right">
                <button onClick={() => togglePaid(p)} className={`text-xs font-semibold px-3 py-1.5 rounded-md ${p.paid ? 'bg-slate-100 text-slate-700 hover:bg-slate-200' : 'bg-emerald-600 text-white hover:bg-emerald-700'}`}>
                  {p.paid ? 'Unpay' : 'Mark Paid'}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AdminResults({ results, matches, reload }) {
  const initial = Object.fromEntries(results.map(r => [r.match_id, r]));
  const [draft, setDraft] = useState(initial);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setDraft(Object.fromEntries(results.map(r => [r.match_id, r])));
  }, [results.length]);

  function setResult(id, field, value) {
    setDraft(d => ({ ...d, [id]: { ...d[id], [field]: value === '' ? undefined : parseInt(value) } }));
  }

  async function save() {
    setBusy(true);
    const rows = [];
    for (const [match_id, r] of Object.entries(draft)) {
      if (r && r.score_a !== undefined && r.score_b !== undefined) {
        rows.push({ match_id, score_a: r.score_a, score_b: r.score_b });
      }
    }
    const { error } = await supabase.from('results').upsert(rows, { onConflict: 'match_id' });
    if (error) alert('Error: ' + error.message);
    await reload();
    setBusy(false);
  }

  if (matches.length === 0) {
    return <div className="text-sm text-slate-500 italic">No matches loaded. Add matches in the Supabase matches table first.</div>;
  }

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <p className="text-xs text-slate-500">Enter final scores. Leaderboard updates instantly.</p>
        <button onClick={save} disabled={busy} className="bg-emerald-600 text-white px-4 py-2 text-sm font-semibold rounded-md hover:bg-emerald-700 disabled:opacity-50">
          {busy ? 'Saving…' : 'Save Results'}
        </button>
      </div>
      <div className="space-y-2">
        {matches.map(m => {
          const r = draft[m.id] || {};
          const filed = r.score_a !== undefined && r.score_b !== undefined;
          return (
            <div key={m.id} className="border border-slate-200 rounded-lg p-3 bg-white">
              <div className="flex items-center justify-between mb-2">
                <div className="text-xs text-slate-500">{m.label}</div>
                <span className={`text-xs px-2 py-0.5 rounded-full font-semibold ${filed ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                  {filed ? 'Final' : 'Pending'}
                </span>
              </div>
              <div className="grid grid-cols-[1fr_auto_auto_auto_1fr] items-center gap-2">
                <div className="text-right font-semibold">{m.team_a}</div>
                <input type="number" min="0" value={r.score_a ?? ''} onChange={e => setResult(m.id, 'score_a', e.target.value)}
                  className="w-12 text-center text-lg font-bold border border-slate-300 rounded py-1 focus:outline-none focus:ring-2 focus:ring-emerald-600" />
                <div className="text-slate-400">–</div>
                <input type="number" min="0" value={r.score_b ?? ''} onChange={e => setResult(m.id, 'score_b', e.target.value)}
                  className="w-12 text-center text-lg font-bold border border-slate-300 rounded py-1 focus:outline-none focus:ring-2 focus:ring-emerald-600" />
                <div className="font-semibold">{m.team_b}</div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function AdminSummary({ participants, picks, bracketPicks, results, matches }) {
  const paid = participants.filter(p => p.paid).length;
  const unpaid = participants.length - paid;
  const collected = paid * ENTRY_FEE;
  const adminFee = collected * ADMIN_FEE_RATE;
  const prizePool = collected - adminFee;

  const Row = ({ label, value, accent }) => (
    <div className="flex justify-between py-2 border-b border-slate-100 last:border-0">
      <span className="text-sm text-slate-700">{label}</span>
      <span className={`font-bold text-sm ${accent ? 'text-emerald-700' : 'text-slate-900'}`}>{value}</span>
    </div>
  );

  return (
    <div className="grid md:grid-cols-2 gap-4">
      <div className="border border-slate-200 rounded-lg p-5">
        <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-3">Financial</div>
        <Row label="Participants" value={participants.length} />
        <Row label="Paid" value={paid} />
        <Row label="Unpaid" value={unpaid} />
        <Row label="Total Collected" value={`$${collected.toLocaleString()}`} />
        <Row label="Admin Fee (4.85%)" value={`$${adminFee.toFixed(2)}`} />
        <Row label="Prize Pool" value={`$${prizePool.toFixed(2)}`} accent />
      </div>
      <div className="border border-slate-200 rounded-lg p-5">
        <div className="text-xs font-semibold text-slate-500 uppercase tracking-wide mb-3">Activity</div>
        <Row label="Matches Loaded" value={matches.length} />
        <Row label="Group Picks Submitted" value={picks.length} />
        <Row label="Bracket Picks Submitted" value={bracketPicks.length} />
        <Row label="Matches Scored" value={`${results.length} / ${matches.length}`} />
      </div>
    </div>
  );
}
