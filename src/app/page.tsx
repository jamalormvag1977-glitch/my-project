'use client';

import { useEffect, useState, useCallback, useRef, Fragment } from 'react';
import { useSession, signOut } from 'next-auth/react';
import PPMManagement from '@/components/ppm-management';
import SoumissionnairesManagement from '@/components/soumissionnaires-management';
import GedManagement from '@/components/ged-management';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
  PieChart, Pie, Cell, AreaChart, Area,
} from 'recharts';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { Separator } from '@/components/ui/separator';
import {
  RefreshCw, TrendingUp, TrendingDown, FileText, DollarSign,
  CheckCircle2, Clock, AlertCircle, XCircle, Search,
  BarChart3, PieChart as PieChartIcon, Activity, Building2,
  CalendarDays, ArrowUpRight, ArrowDownRight, Upload, FileSpreadsheet,
  CloudUpload, AlertTriangle, CheckCircle, ChevronUp, ChevronDown, ChevronLeft, ChevronRight,
  X, ClipboardList, History, Download, Printer, Send, Wallet, Shield, Eye, Users, UserCheck, UserX, LogOut,
  Scale, Gavel, FileCheck, FileX, Ban, Megaphone, FileSignature, ListTodo,
  Timer, ArrowLeftRight, FileSearch, MapPin, Tag, Banknote, Percent, Hash, FolderOpen
} from 'lucide-react';

/* ── Types ────────────────────────────────────────────── */
interface PPMProject {
  id: number;
  typeBudget: string;
  natureBudget: string;
  sourceFinancement?: string | null;
  programme?: string | null;
  projet?: string | null;
  delaisExecution?: string | null;
  numAO: string | number | null;
  entite: string;
  objet: string;
  cp: number;
  ce: number;
  estimationAdmin: number | null;
  dateOuverture: string | null;
  situationAvancement: string;
  dateJugement: string | null;
  attributaire: string | null;
  montantExtrait: number | null;
  numMarche: string | null;
  montantEngagement: number | null;
  engagementCP: number | null;
  engagementCE: number | null;
  dateEngagement: string | null;
  delaisExecution: string | null;
}

interface Soumissionnaire {
  semaine: string;
  seance: string;
  objetSeance: string;
  president: string;
  nom: string | null;
  decisionCommission: string;
  offreFinanciere: string | null;
  decisionCommissionOF: string;
}

interface SoumissionnaireProjet {
  numAO: string;
  entite: string;
  numAOComplet: string;
  objetAO: string;
  nbSoumissionnaires: number;
  nbSoumissionnairesUniques: number;
  soumissionnaires: Soumissionnaire[];
}

interface SoumissionnaireData {
  lastUpdated: string;
  fileName: string;
  totalProjets: number;
  totalSoumissionnaires: number;
  projets: Record<string, SoumissionnaireProjet>;
}

interface KPIs {
  totalProjects: number;
  totalCP: number;
  totalCE: number;
  totalBudget: number;
  totalEstimation: number;
  totalEngagement: number;
  totalMontantExtrait: number;
  engagementRate: number;
  extractionRate: number;
}

interface PPMData {
  lastUpdated: string;
  fileChecksum?: string;
  fileName?: string;
  fileLastModified?: string;
  fileSize?: number;
  dataSaved?: boolean;
  projects: PPMProject[];
  kpis: KPIs;
  statusCount: Record<string, number>;
  entityBudget: Record<string, { cp: number; ce: number; estimation: number; engagement: number; count: number }>;
  natureBudget: Record<string, { cp: number; ce: number; count: number }>;
  typeBudget: Record<string, { cp: number; ce: number; count: number }>;
  monthlyTimeline: Record<string, { count: number; estimation: number; engagement: number }>;
  entityEngagementRate: Record<string, number>;
}

/* ── Helpers ──────────────────────────────────────────── */
const formatSeanceLabel = (value: string | null | undefined): string => {
  if (!value) return '—';
  return String(value)
    .replace(/\s+/g, ' ')
    .replace(/Séance\s*du\s*(\d{1,2})\s*([A-Za-zÀ-ÿ]+)\s*(\d{4})/i, 'Séance du $1 $2 $3')
    .trim();
};

const isAdmisDecision = (d: string | null | undefined): boolean => {
  if (!d) return false;
  return d === 'Admis' || d.includes('Admis') || d.includes('acceptables') || d.includes('retenue');
};

const isEcarteDecision = (d: string | null | undefined): boolean => {
  if (!d) return false;
  return d.includes('Ecarté');
};

const isReporteeDecision = (d: string | null | undefined): boolean => {
  if (!d) return false;
  return d.includes('reportée') || d.includes('reporté');
};

const isAnnuleDecision = (d: string | null | undefined): boolean => {
  if (!d) return false;
  return d.includes('Annulé') || d.includes('Pas de soumissionnaires');
};

// Count unique soumissionnaires by their "best" decision across all séances
// Admis = has at least one "Admis" decision; Ecarté = only "Ecarté" decisions; En attente = neither
const countUniqueByDecision = (soumissionnaires: Soumissionnaire[]): { admis: number; ecarts: number; enAttente: number; reportee: number; annule: number } => {
  const byName: Record<string, { hasAdmis: boolean; hasEcarte: boolean; hasReportee: boolean; hasAnnule: boolean }> = {};
  soumissionnaires.forEach(s => {
    if (!s.nom) return;
    if (!byName[s.nom]) byName[s.nom] = { hasAdmis: false, hasEcarte: false, hasReportee: false, hasAnnule: false };
    if (isAdmisDecision(s.decisionCommission)) byName[s.nom].hasAdmis = true;
    if (isEcarteDecision(s.decisionCommission)) byName[s.nom].hasEcarte = true;
    if (isReporteeDecision(s.decisionCommission)) byName[s.nom].hasReportee = true;
    if (isAnnuleDecision(s.decisionCommission)) byName[s.nom].hasAnnule = true;
  });
  let admis = 0, ecarts = 0, enAttente = 0, reportee = 0, annule = 0;
  Object.values(byName).forEach(v => {
    if (v.hasAdmis) admis++;
    else if (v.hasEcarte) ecarts++;
    else if (v.hasReportee) reportee++;
    else if (v.hasAnnule) annule++;
    else enAttente++;
  });
  return { admis, ecarts, enAttente, reportee, annule };
};

const fmtM = (n: number) => {
  if (n >= 1_000_000_000) return (n / 1_000_000_000).toFixed(2) + ' MDH';
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(2) + ' MDH';
  if (n >= 1_000) return (n / 1_000).toFixed(1) + ' KDH';
  return n.toLocaleString('fr-FR') + ' DH';
};

// Tooltip for AO numbers containing "ex" (e.g. "25 ex 2" = AO 25 relaunched after AO 2 was cancelled/unsuccessful)
const exAOTitle = (numAO: string | number | null): string | undefined => {
  if (!numAO || !String(numAO).includes('ex')) return undefined;
  const parts = String(numAO).split('ex');
  const newAO = parts[0].trim();
  const refAO = parts[1]?.trim();
  return `AO n°${newAO} relancé suite au jugement de l'AO n°${refAO} (annulé ou infructueux)`;
};

// Helper: extract base AO number (strip "ex" suffix and anything after)
const getBaseAONumber = (numAO: string): string => {
  const exIndex = numAO.indexOf('ex');
  if (exIndex === -1) return numAO.trim();
  return numAO.substring(0, exIndex).trim();
};

// Helper: find PPM project matching a soumissionnaire project
// Handles "ex" notation: soum numAO="25" can match PPM numAO="25 ex 2" and vice versa
const findPPMForSoum = (projects: PPMProject[] | undefined, numAO: string, entite: string): PPMProject | undefined => {
  if (!projects) return undefined;
  // 1. Exact match
  let match = projects.find(p => String(p.numAO) === numAO && p.entite === entite);
  if (match) return match;
  // 2. If soum numAO doesn't have "ex", try matching PPM entries that start with numAO + " ex"
  if (!numAO.includes('ex')) {
    match = projects.find(p => {
      const pNum = String(p.numAO);
      return pNum.startsWith(numAO + ' ex') && p.entite === entite;
    });
    if (match) return match;
  }
  // 3. If soum numAO has "ex", try matching PPM entries by base AO number
  if (numAO.includes('ex')) {
    const baseAO = getBaseAONumber(numAO);
    match = projects.find(p => {
      const pNum = String(p.numAO);
      return (pNum === baseAO || pNum.startsWith(baseAO + ' ex')) && p.entite === entite;
    });
    if (match) return match;
  }
  // 4. Fallback: try matching by base AO number on both sides
  const soumBase = getBaseAONumber(numAO);
  match = projects.find(p => {
    const ppmBase = getBaseAONumber(String(p.numAO));
    return soumBase === ppmBase && p.entite === entite;
  });
  return match;
};

const fmtMDH = (n: number) => (n / 1_000_000).toFixed(2) + ' MDH';
const fmtNum = (n: number) => (n / 1_000_000).toFixed(2);

// Compute AO status indicators for a group of projects
const computeAOIndicators = (projects: PPMProject[]) => {
  const nbOuvert = projects.filter(p => ['En cours de jugement','Jugé','Engagé','Infructueux','Annulé'].includes(p.situationAvancement)).length;
  const nbJuge = projects.filter(p => p.situationAvancement === 'Jugé' || p.situationAvancement === 'En cours de jugement').length;
  const nbEngage = projects.filter(p => p.situationAvancement === 'Engagé').length;
  const nbInfructueux = projects.filter(p => p.situationAvancement === 'Infructueux').length;
  const nbAnnule = projects.filter(p => p.situationAvancement === 'Annulé').length;
  const nbPublie = projects.filter(p => p.situationAvancement === 'Publié sur PMP').length;
  const nbDaoCE = projects.filter(p => p.situationAvancement === 'DAO Envoyé au CE').length;
  const nbProgrammer = projects.filter(p => p.situationAvancement === 'A programmer').length;
  const engCP = projects.reduce((s, p) => s + (p.engagementCP || 0), 0);
  const engCE = projects.reduce((s, p) => s + (p.engagementCE || 0), 0);
  return { nbOuvert, nbJuge, nbEngage, nbInfructueux, nbAnnule, nbPublie, nbDaoCE, nbProgrammer, engCP, engCE };
};

// Reusable AO indicator header columns
const aoIndicatorHeaders = () => (
  <>
    <th className="px-3 py-2.5 text-center text-blue-500">Ouvert</th>
    <th className="px-3 py-2.5 text-center text-amber-500">Jugé</th>
    <th className="px-3 py-2.5 text-center text-green-500">Engagé</th>
    <th className="px-3 py-2.5 text-center text-red-500">Infruct.</th>
    <th className="px-3 py-2.5 text-center text-slate-400">Annulé</th>
    <th className="px-3 py-2.5 text-center text-violet-500">Publié</th>
    <th className="px-3 py-2.5 text-center text-cyan-500">DAO CE</th>
    <th className="px-3 py-2.5 text-center text-gray-400">Progr.</th>
  </>
);

// Reusable AO indicator cells for a row
const aoIndicatorCells = (ind: ReturnType<typeof computeAOIndicators>) => (
  <>
    <td className="px-3 py-2.5 text-center">{ind.nbOuvert > 0 ? <Badge className="bg-blue-100 text-blue-700 border-0 text-[10px]">{ind.nbOuvert}</Badge> : <span className="text-slate-300">—</span>}</td>
    <td className="px-3 py-2.5 text-center">{ind.nbJuge > 0 ? <Badge className="bg-amber-100 text-amber-700 border-0 text-[10px]">{ind.nbJuge}</Badge> : <span className="text-slate-300">—</span>}</td>
    <td className="px-3 py-2.5 text-center">{ind.nbEngage > 0 ? <Badge className="bg-green-100 text-green-700 border-0 text-[10px]">{ind.nbEngage}</Badge> : <span className="text-slate-300">—</span>}</td>
    <td className="px-3 py-2.5 text-center">{ind.nbInfructueux > 0 ? <Badge className="bg-red-100 text-red-700 border-0 text-[10px]">{ind.nbInfructueux}</Badge> : <span className="text-slate-300">—</span>}</td>
    <td className="px-3 py-2.5 text-center">{ind.nbAnnule > 0 ? <Badge className="bg-slate-200 text-slate-600 border-0 text-[10px]">{ind.nbAnnule}</Badge> : <span className="text-slate-300">—</span>}</td>
    <td className="px-3 py-2.5 text-center">{ind.nbPublie > 0 ? <Badge className="bg-violet-100 text-violet-700 border-0 text-[10px]">{ind.nbPublie}</Badge> : <span className="text-slate-300">—</span>}</td>
    <td className="px-3 py-2.5 text-center">{ind.nbDaoCE > 0 ? <Badge className="bg-cyan-100 text-cyan-700 border-0 text-[10px]">{ind.nbDaoCE}</Badge> : <span className="text-slate-300">—</span>}</td>
    <td className="px-3 py-2.5 text-center">{ind.nbProgrammer > 0 ? <Badge className="bg-gray-100 text-gray-700 border-0 text-[10px]">{ind.nbProgrammer}</Badge> : <span className="text-slate-300">—</span>}</td>
  </>
);

// Reusable engagement rate cell (progress bar + percentage)
const tauxEngagementCell = (numerator: number, denominator: number) => {
  const rate = denominator > 0 ? Math.round((numerator / denominator) * 100) : 0;
  return (
    <td className="px-3 py-2.5">
      <div className="flex items-center gap-2">
        <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
          <div className="h-full rounded-full" style={{ width: `${Math.min(100, rate)}%`, backgroundColor: rate >= 50 ? '#16a34a' : rate >= 25 ? '#d97706' : '#dc2626' }} />
        </div>
        <span className={`font-bold w-8 text-right text-[10px] ${rate >= 50 ? 'text-green-600' : rate >= 25 ? 'text-amber-600' : 'text-red-600'}`}>{rate}%</span>
      </div>
    </td>
  );
};

const fmtFull = (n: number) =>
  new Intl.NumberFormat('fr-FR', { style: 'decimal', minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(n);

const fmtFileSize = (bytes: number) => {
  if (bytes >= 1_048_576) return (bytes / 1_048_576).toFixed(1) + ' Mo';
  if (bytes >= 1024) return (bytes / 1024).toFixed(0) + ' Ko';
  return bytes + ' octets';
};

const statusColor: Record<string, string> = {
  'Ouvert': '#3b82f6',
  'Engagé': '#16a34a',
  'Jugé': '#2563eb',
  'En cours de jugement': '#d97706',
  'En cours de jugement des offres': '#e97c16',
  'Publié sur PMP': '#7c3aed',
  'DAO Envoyé au CE': '#0891b2',
  'A programmer': '#6b7280',
  'Infructueux': '#dc2626',
  'Annulé': '#991b1b',
};

const statusIcon: Record<string, React.ReactNode> = {
  'Ouvert': <CalendarDays className="w-3.5 h-3.5" />,
  'Engagé': <CheckCircle2 className="w-3.5 h-3.5" />,
  'Jugé': <CheckCircle2 className="w-3.5 h-3.5" />,
  'En cours de jugement': <Clock className="w-3.5 h-3.5" />,
  'En cours de jugement des offres': <Clock className="w-3.5 h-3.5" />,
  'Publié sur PMP': <Activity className="w-3.5 h-3.5" />,
  'DAO Envoyé au CE': <Send className="w-3.5 h-3.5" />,
  'A programmer': <AlertCircle className="w-3.5 h-3.5" />,
  'Infructueux': <XCircle className="w-3.5 h-3.5" />,
  'Annulé': <XCircle className="w-3.5 h-3.5" />,
};

const CHART_COLORS = ['#2563eb', '#16a34a', '#d97706', '#7c3aed', '#dc2626', '#0891b2', '#be185d'];

const monthLabel = (m: string) => {
  const months = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Jun', 'Jul', 'Aoû', 'Sep', 'Oct', 'Nov', 'Déc'];
  const parts = m.split('-');
  if (parts.length < 2) return m;
  const [y, mm] = parts;
  const monthIdx = parseInt(mm) - 1;
  if (isNaN(monthIdx) || monthIdx < 0 || monthIdx > 11) return m;
  return months[monthIdx] + ' ' + y.slice(2);
};

/* ── AnimatedNumber Component ──────────────────────────── */
function AnimatedNumber({ value, duration = 1200, format }: { value: number; duration?: number; format?: 'number' | 'mdh' | 'amount' }) {
  const safeValue = typeof value === 'number' && !isNaN(value) ? value : 0;
  const [display, setDisplay] = useState(safeValue);
  const prevValue = useRef(safeValue);
  const rafRef = useRef<number>();

  useEffect(() => {
    const start = prevValue.current;
    const end = safeValue;
    const diff = end - start;
    if (diff === 0) return;

    const startTime = performance.now();
    const step = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = format === 'mdh' ? +(start + diff * eased).toFixed(2) : Math.round(start + diff * eased);
      setDisplay(next);
      if (progress < 1) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        prevValue.current = end;
      }
    };
    rafRef.current = requestAnimationFrame(step);
    return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); };
  }, [safeValue, duration, format]);

  if (format === 'mdh') return <>{display.toFixed(2)}</>;
  if (format === 'number') return <>{display.toLocaleString('fr-FR')}</>;
  return <>{fmtM(display)}</>;
}

/* ── Custom Tooltip ───────────────────────────────────── */
function CustomTooltip({ active, payload, label }: { active?: boolean; payload?: Array<{ name: string; value: number; color: string }>; label?: string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="glass-card rounded-xl px-4 py-3 shadow-xl animate-fade-in-up" style={{ animationDuration: '0.2s' }}>
      <p className="text-sm font-semibold text-gray-800 mb-1.5">{label}</p>
      {payload.map((p, i) => (
        <p key={i} className="text-xs flex items-center gap-2 text-gray-600">
          <span className="w-2.5 h-2.5 rounded-full inline-block shadow-sm" style={{ background: p.color }} />
          {p.name} : <strong className="text-gray-900">{fmtM(p.value)}</strong>
        </p>
      ))}
    </div>
  );
}

/* ── Upload Component ─────────────────────────────────── */
function FileUploader({ onUploadSuccess }: { onUploadSuccess: (data: PPMData) => void }) {
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadResult, setUploadResult] = useState<{ success: boolean; message: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFile = useCallback(async (file: File) => {
    const validExts = ['.xlsx', '.xls'];
    const ext = file.name.substring(file.name.lastIndexOf('.')).toLowerCase();
    if (!validExts.includes(ext)) {
      setUploadResult({ success: false, message: 'Format non supporté. Utilisez .xlsx ou .xls' });
      return;
    }

    setUploading(true);
    setUploadResult(null);

    try {
      const formData = new FormData();
      formData.append('file', file);

      const res = await fetch('/api/ppm', { method: 'POST', body: formData });
      const json = await res.json();

      if (res.ok && json.uploadSuccess) {
        setUploadResult({ success: true, message: json.message });
        onUploadSuccess(json);
      } else {
        setUploadResult({ success: false, message: json.error || 'Erreur inconnue' });
      }
    } catch {
      setUploadResult({ success: false, message: 'Erreur réseau lors du chargement' });
    } finally {
      setUploading(false);
    }
  }, [onUploadSuccess]);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  }, [handleFile]);

  const handleInputChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) handleFile(file);
  }, [handleFile]);

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`relative border-2 border-dashed rounded-2xl p-8 text-center transition-all duration-300 cursor-pointer
        ${isDragging
          ? 'border-blue-500 bg-blue-50/60 scale-[1.02] shadow-lg shadow-blue-100'
          : 'border-slate-300 bg-slate-50/50 hover:border-blue-400 hover:bg-blue-50/30'
        }
        ${uploading ? 'pointer-events-none opacity-60' : ''}
      `}
      onClick={() => fileInputRef.current?.click()}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.xls"
        className="hidden"
        onChange={handleInputChange}
      />

      {uploading ? (
        <div className="space-y-3">
          <div className="relative w-14 h-14 mx-auto">
            <div className="absolute inset-0 rounded-full border-4 border-slate-200" />
            <div className="absolute inset-0 rounded-full border-4 border-blue-500 border-t-transparent animate-spin" />
          </div>
          <p className="text-sm font-medium text-blue-600">Chargement en cours...</p>
          <p className="text-xs text-slate-400">Analyse du fichier Excel</p>
        </div>
      ) : (
        <div className="space-y-3">
          <div className={`w-16 h-16 mx-auto rounded-2xl flex items-center justify-center transition-all duration-300
            ${isDragging ? 'bg-blue-100 scale-110' : 'bg-gradient-to-br from-blue-50 to-blue-100'}`}>
            {isDragging ? (
              <CloudUpload className="w-8 h-8 text-blue-500 animate-bounce" />
            ) : (
              <FileSpreadsheet className="w-8 h-8 text-blue-500" />
            )}
          </div>
          <div>
            <p className="text-sm font-semibold text-slate-700">
              {isDragging ? 'Déposez le fichier ici' : 'Glissez-déposez votre fichier Excel'}
            </p>
            <p className="text-xs text-slate-400 mt-1">
              ou <span className="text-blue-500 underline font-medium">cliquez pour parcourir</span>
            </p>
          </div>
          <div className="flex items-center justify-center gap-2 text-[10px] text-slate-400">
            <Badge variant="outline" className="text-[9px] h-5">.xlsx</Badge>
            <Badge variant="outline" className="text-[9px] h-5">.xls</Badge>
          </div>
        </div>
      )}

      {uploadResult && (
        <div className={`mt-4 p-3 rounded-xl flex items-center gap-2 text-sm transition-all duration-300
          ${uploadResult.success ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-red-50 text-red-700 border border-red-200'}`}>
          {uploadResult.success ? (
            <CheckCircle className="w-4 h-4 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          )}
          <span className="text-xs font-medium">{uploadResult.message}</span>
        </div>
      )}
    </div>
  );
}

/* ── Live Clock Component ─────────────────────────────── */
function LiveClock() {
  const [time, setTime] = useState(new Date());
  useEffect(() => {
    const id = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <span className="text-[10px] font-mono text-slate-400">
      {time.toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })}
      {' · '}
      {time.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
    </span>
  );
}

/* ── Sparkline Component ──────────────────────────────── */
function Sparkline({ data, color, width = 60, height = 24 }: { data: number[]; color: string; width?: number; height?: number }) {
  if (data.length < 2) return null;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;
  const points = data.map((v, i) => {
    const x = (i / (data.length - 1)) * width;
    const y = height - ((v - min) / range) * (height - 4) - 2;
    return `${x},${y}`;
  }).join(' ');
  return (
    <svg width={width} height={height} className="inline-block">
      <polyline fill="none" stroke={color} strokeWidth="1.5" points={points} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/* ── Skeleton Card for Loading ─────────────────────────── */
function SkeletonCard() {
  return (
    <div className="rounded-xl border border-slate-100 bg-white p-5 space-y-3">
      <div className="flex items-start justify-between">
        <div className="w-9 h-9 rounded-xl animate-shimmer" />
        <div className="w-16 h-4 rounded animate-shimmer" />
      </div>
      <div className="w-24 h-6 rounded animate-shimmer" />
      <div className="w-32 h-3 rounded animate-shimmer" />
      <div className="w-full h-3 rounded animate-shimmer" />
    </div>
  );
}

/* ── Main Page ────────────────────────────────────────── */
export default function Dashboard() {
  const { data: session, status: sessionStatus } = useSession();
  const isAdmin = (session?.user as any)?.role === 'admin';
  const isAuthenticated = !!session?.user;
  
  const [data, setData] = useState<PPMData | null>(null);
  const [selectedYear, setSelectedYear] = useState<number>(2026);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterEntity, setFilterEntity] = useState('all');
  const [filterNature, setFilterNature] = useState('all');
  const [filterType, setFilterType] = useState('all');
  const [filterProgramme, setFilterProgramme] = useState('all');
  const [filterProjet, setFilterProjet] = useState('all');
  const [filterSource, setFilterSource] = useState('all');
  const [filterAttributaire, setFilterAttributaire] = useState('all');
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [fileChanged, setFileChanged] = useState(false);
  const [showUpload, setShowUpload] = useState(false);
  const [expandedRow, setExpandedRow] = useState<number | null>(null);
  const lastChecksumRef = useRef<string | null>(null);
  const [sidebarTab, setSidebarTab] = useState<'entity' | 'step' | 'history' | 'soumissionnaires' | 'fiches' | 'reports' | 'alerts' | 'delais' | 'dashboard' | 'gestion' | 'ged'>('dashboard');
  const [expandedAO, setExpandedAO] = useState<number | null>(null);
  const [sidebarSearch, setSidebarSearch] = useState('');
  const [sidebarStatusFilter, setSidebarStatusFilter] = useState('all');
  const [mounted, setMounted] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [reportType, setReportType] = useState<string>('synthese');
  const [expandedReportEntity, setExpandedReportEntity] = useState<string | null>(null);
  const [soumissionnaireData, setSoumissionnaireData] = useState<SoumissionnaireData | null>(null);
  const [selectedSoumProjet, setSelectedSoumProjet] = useState<SoumissionnaireProjet | null>(null);
  const [showSoumModal, setShowSoumModal] = useState(false);
  const [showSoumUpload, setShowSoumUpload] = useState(false);
  const [soumUploading, setSoumUploading] = useState(false);
  const [soumUploadResult, setSoumUploadResult] = useState<{ success: boolean; message: string } | null>(null);
  const [ficheSearch, setFicheSearch] = useState('');
  const [ficheStatusFilter, setFicheStatusFilter] = useState('all');
  const [ficheEntityFilter, setFicheEntityFilter] = useState('all');
  const [expandedFiche, setExpandedFiche] = useState<number | null>(null);
  const [fichePrintMode, setFichePrintMode] = useState(false);
  const [gedAoId, setGedAoId] = useState<string | null>(null);

  /* ── Pipeline Order & Status Mapping ── */
  const PIPELINE_ORDER = ['Ouvert','En cours de jugement','Jugé','Engagé','Infructueux','Annulé','Publié sur PMP','DAO Envoyé au CE','A programmer'] as const;
  const PIPELINE_STATUS_MAP: Record<string, string> = {
    'Ouvert': '__computed__',
    'En cours de jugement': 'En cours de jugement',
    'Jugé': 'Jugé',
    'Engagé': 'Engagé',
    'Infructueux': 'Infructueux',
    'Annulé': 'Annulé',
    'Publié sur PMP': 'Publié sur PMP',
    'DAO Envoyé au CE': 'DAO Envoyé au CE',
    'A programmer': 'A programmer',
  };

  const fetchData = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    setRefreshing(true);
    try {
      const res = await fetch(`/api/ppm?year=${selectedYear}`, { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        if (json.year === selectedYear || (json.projects && json.projects.length > 0)) {
          setData(json);
          lastChecksumRef.current = json.fileChecksum || null;
          setFileChanged(false);
        } else if (selectedYear === 2026) {
          await fetchStaticJsonFallback();
        } else {
          setData(json);
          lastChecksumRef.current = json.fileChecksum || null;
        }
      } else if (selectedYear === 2026) {
        await fetchStaticJsonFallback();
      }
    } catch (e) {
      console.error('API fetch error, trying static JSON fallback:', e);
      await fetchStaticJsonFallback();
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [selectedYear]);

  const fetchStaticJsonFallback = useCallback(async () => {
    try {
      const res = await fetch('/data/ppm.json');
      if (res.ok) {
        const json = await res.json();
        if (json.projects && json.projects.length > 0) {
          setData(json);
          lastChecksumRef.current = json.fileChecksum || null;
          setFileChanged(false);
        }
      }
    } catch (e2) {
      console.error('Static JSON fallback also failed:', e2);
    }
  }, []);

  // Initial load
  useEffect(() => {
    fetchData(true);
  }, [fetchData]);

  // Mark mounted for animation
  useEffect(() => {
    const t = setTimeout(() => setMounted(true), 100);
    return () => clearTimeout(t);
  }, []);

  // Intelligent auto-refresh: check checksum every 5s, full data fetch only if changed
  useEffect(() => {
    if (!autoRefresh || !lastChecksumRef.current) return;

    const checkInterval = setInterval(async () => {
      try {
        const res = await fetch('/api/ppm', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ checksum: lastChecksumRef.current, year: selectedYear }),
        });
        const json = await res.json();
        if (json.changed) {
          setFileChanged(true);
          // Auto-fetch new data
          const dataRes = await fetch(`/api/ppm?year=${selectedYear}`, { cache: 'no-store' });
          const newData = await dataRes.json();
          if (dataRes.ok) {
            setData(newData);
            lastChecksumRef.current = newData.fileChecksum || null;
            setFileChanged(false);
          }
        }
      } catch {
        // silently ignore
      }
    }, 5000);

    return () => clearInterval(checkInterval);
  }, [autoRefresh, selectedYear]);

  const handleUploadSuccess = useCallback((newData: PPMData) => {
    setData(newData);
    lastChecksumRef.current = newData.fileChecksum || null;
    setShowUpload(false);
  }, []);

  /* ── Fetch Soumissionnaire Data ── */
  const fetchSoumissionnaires = useCallback(async () => {
    try {
      const res = await fetch(`/api/soumissionnaires?year=${selectedYear}`, { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        setSoumissionnaireData(json);
      } else if (selectedYear === 2026) {
        // Fallback to static JSON for the legacy exercise
        const fallbackRes = await fetch('/data/soumissionnaires.json');
        if (fallbackRes.ok) {
          const json = await fallbackRes.json();
          setSoumissionnaireData(json);
        }
      }
    } catch (e) {
      // Try static JSON fallback
      try {
        const fallbackRes = await fetch('/data/soumissionnaires.json');
        if (fallbackRes.ok) {
          const json = await fallbackRes.json();
          setSoumissionnaireData(json);
        }
      } catch (e2) {
        console.error('Soumissionnaire data fetch failed:', e2);
      }
    }
  }, [selectedYear]);

  // Load bidder data whenever the fiscal year changes
  useEffect(() => {
    fetchSoumissionnaires();
  }, [fetchSoumissionnaires]);

  /* ── Open soumissionnaire modal for a project ── */
  const openSoumModal = useCallback((numAO: string | number | null, entite: string) => {
    if (!soumissionnaireData || !numAO) return;
    const key = String(numAO) + '/' + entite;
    const projet = soumissionnaireData.projets[key];
    if (projet) {
      setSelectedSoumProjet(projet);
      setShowSoumModal(true);
    }
  }, [soumissionnaireData]);

  /* ── Upload soumissionnaire Excel ── */
  const handleSoumUpload = useCallback(async (file: File) => {
    const ext = file.name.substring(file.name.lastIndexOf('.')).toLowerCase();
    if (!['.xlsx', '.xls'].includes(ext)) {
      setSoumUploadResult({ success: false, message: 'Format non supporté. Utilisez .xlsx ou .xls' });
      return;
    }
    setSoumUploading(true);
    setSoumUploadResult(null);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/soumissionnaires', { method: 'POST', body: formData });
      const json = await res.json();
      if (res.ok && json.success) {
        setSoumUploadResult({ success: true, message: json.message || 'Fichier soumissionnaires mis à jour avec succès' });
        // Refresh soumissionnaire data
        await fetchSoumissionnaires();
        setTimeout(() => { setShowSoumUpload(false); setSoumUploadResult(null); }, 2000);
      } else {
        setSoumUploadResult({ success: false, message: json.error || 'Erreur lors du chargement' });
      }
    } catch {
      setSoumUploadResult({ success: false, message: 'Erreur réseau lors du chargement' });
    } finally {
      setSoumUploading(false);
    }
  }, [fetchSoumissionnaires]);

  // Reset expanded when filters change
  useEffect(() => {
    setExpandedRow(null);
  }, [filterStatus, filterEntity, filterNature, filterType, filterProgramme, filterProjet, filterSource, filterAttributaire, searchTerm]);

  /* ── exportToExcel - MUST be before early return (Rules of Hooks) ── */
  const exportToExcel = useCallback(() => {
    if (!data) return;
    const projectsToExport = data.projects;
    const headers = ['#', 'Entité', 'Objet', 'Nature', 'Type', 'CP', 'CE', 'Estimation', 'Statut', 'Ouverture Plis', 'Jugement', 'Engagement', 'Engagé le', 'Montant Engagement', 'Engag. CP', 'Engag. CE', 'Montant Extrait', 'Attributaire', 'N° AO', 'N° Marché'];
    const rows = projectsToExport.map(p => [
      p.id, p.entite, `"${p.objet.replace(/"/g, '""')}"`, p.natureBudget, p.typeBudget,
      p.cp || '', p.ce || '', p.estimationAdmin || '',
      p.situationAvancement, p.dateOuverture || '', p.dateJugement || '', p.montantEngagement || '',
      p.dateEngagement || '', p.montantEngagement || '', p.engagementCP || '', p.engagementCE || '',
      p.montantExtrait || '', p.attributaire || '', p.numAO || '', p.numMarche || ''
    ]);
    const csvContent = [headers.join(';'), ...rows.map(r => r.join(';'))].join('\n');
    const BOM = '\uFEFF';
    const blob = new Blob([BOM + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `PPM_2026_Export_${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }, [data]);

  /* ── Auth guard ── */
  if (sessionStatus === 'loading') {
    return (
      <div className="min-h-screen bg-gradient-to-br from-gray-950 via-gray-900 to-gray-950 flex items-center justify-center">
        <div className="text-center space-y-4">
          <div className="w-12 h-12 mx-auto rounded-xl bg-gradient-to-br from-blue-500 to-violet-500 flex items-center justify-center shadow-lg shadow-blue-500/30">
            <BarChart3 className="w-6 h-6 text-white animate-pulse" />
          </div>
          <p className="text-sm text-gray-400">Vérification de l&apos;authentification...</p>
        </div>
      </div>
    );
  }

  if (sessionStatus === 'unauthenticated') {
    if (typeof window !== 'undefined') {
      window.location.href = '/login';
    }
    return null;
  }

  /* ── Premium Loading skeleton ── */
  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-blue-50/30 dot-pattern">
        <div className="max-w-[1800px] mx-auto px-4 sm:px-6 lg:px-8 py-8">
          {/* Header skeleton */}
          <div className="flex items-center gap-4 mb-8">
            <div className="w-12 h-12 rounded-xl animate-shimmer" />
            <div className="space-y-2">
              <div className="w-48 h-6 rounded animate-shimmer" />
              <div className="w-32 h-3 rounded animate-shimmer" />
            </div>
          </div>
          {/* Filter skeleton */}
          <div className="rounded-xl p-4 mb-6 border border-slate-100 bg-white/70">
            <div className="flex gap-3">
              <div className="flex-1 h-10 rounded-lg animate-shimmer" />
              <div className="w-36 h-10 rounded-lg animate-shimmer" />
              <div className="w-36 h-10 rounded-lg animate-shimmer" />
            </div>
          </div>
          {/* KPI skeleton */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 mb-6">
            {[1,2,3,4,5].map(i => (
              <SkeletonCard key={i} />
            ))}
          </div>
          {/* Chart skeleton */}
          <div className="print-rates-grid grid grid-cols-1 lg:grid-cols-2 gap-4">
            {[1,2].map(i => (
              <div key={i} className="rounded-xl border border-slate-100 bg-white p-5">
                <div className="w-48 h-4 rounded animate-shimmer mb-4" />
                <div className="w-full h-72 rounded-lg animate-shimmer" />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  /* ── No data state ── */
  if (!data) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-blue-50/30 flex items-center justify-center">
        <div className="text-center space-y-4 p-8">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-gradient-to-br from-blue-100 to-blue-200 flex items-center justify-center">
            <FileText className="w-8 h-8 text-blue-500" />
          </div>
          <h2 className="text-xl font-semibold text-slate-800">Chargement des données</h2>
          <p className="text-sm text-slate-500 max-w-md">Impossible de charger les données du PPM. Veuillez vérifier que les fichiers Excel sont disponibles ou réessayez.</p>
          <button
            onClick={() => fetchData(true)}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium"
          >
            <RefreshCw className="w-4 h-4 inline mr-2" />
            Réessayer
          </button>
        </div>
      </div>
    );
  }

  const { projects, kpis, statusCount, entityBudget, natureBudget, typeBudget, monthlyTimeline, entityEngagementRate } = data;

  /* ── Filtered projects ── */
  const filtered = projects.filter(p => {
    const matchSearch = !searchTerm ||
      p.objet.toLowerCase().includes(searchTerm.toLowerCase()) ||
      p.entite.toLowerCase().includes(searchTerm.toLowerCase()) ||
      p.attributaire?.toLowerCase().includes(searchTerm.toLowerCase());
    const matchStatus = filterStatus === 'all' || p.situationAvancement === filterStatus;
    const matchEntity = filterEntity === 'all' || p.entite === filterEntity;
    const matchNature = filterNature === 'all' || p.natureBudget === filterNature;
    const matchType = filterType === 'all' || p.typeBudget === filterType;
    const matchProgramme = filterProgramme === 'all' || p.programme === filterProgramme;
    const matchProjet = filterProjet === 'all' || p.projet === filterProjet;
    const matchSource = filterSource === 'all' || p.sourceFinancement === filterSource;
    const matchAttributaire = filterAttributaire === 'all' || p.attributaire === filterAttributaire;
    return matchSearch && matchStatus && matchEntity && matchNature && matchType && matchProgramme && matchProjet && matchSource && matchAttributaire;
  });

  const entities = [...new Set(projects.map(p => p.entite))].sort();
  const natures = [...new Set(projects.map(p => p.natureBudget))].sort();
  const types = [...new Set(projects.map(p => p.typeBudget))].sort();
  const programmes = [...new Set(projects.map(p => p.programme).filter(Boolean))].sort();
  const projets = [...new Set(projects.map(p => p.projet).filter(Boolean))].sort();
  const sources = [...new Set(projects.map(p => p.sourceFinancement).filter(Boolean))].sort();
  const attributaires = [...new Set(projects.map(p => p.attributaire).filter(Boolean))].sort();
  const classementAttributaires = Object.values(projects.reduce((acc, p) => {
    const nom = (p.attributaire || '').trim();
    if (!nom) return acc;
    const key = nom.toLocaleLowerCase('fr');
    if (!acc[key]) acc[key] = { nom, nombreMarches: 0, montantCumule: 0, ao: [] as string[] };
    acc[key].nombreMarches += 1;
    acc[key].montantCumule += Number(p.montantExtrait || 0);
    acc[key].ao.push(String(p.numAO || p.id || ''));
    return acc;
  }, {} as Record<string, { nom: string; nombreMarches: number; montantCumule: number; ao: string[] }>))
    .sort((a, b) => b.montantCumule - a.montantCumule || b.nombreMarches - a.nombreMarches);

  const statuses = [...new Set(projects.map(p => p.situationAvancement))].sort((a, b) => {
    const aIdx = PIPELINE_ORDER.findIndex(p => (PIPELINE_STATUS_MAP[p] || p) === a);
    const bIdx = PIPELINE_ORDER.findIndex(p => (PIPELINE_STATUS_MAP[p] || p) === b);
    const aOrder = aIdx >= 0 ? aIdx : PIPELINE_ORDER.length;
    const bOrder = bIdx >= 0 ? bIdx : PIPELINE_ORDER.length;
    return aOrder - bOrder;
  });

  // Today for filtering daily openings and Ouvert status
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // Helper: check if a date string is valid YYYY-MM-DD
  const isValidDate = (d: string | null): d is string => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d);

  // Ouvert projects: dateOuverture exists AND <= today
  const ouvertProjects = filtered.filter(p => isValidDate(p.dateOuverture) && new Date(p.dateOuverture) <= today);

  // Daily openings computation for sidebar history tab — only dates <= today
  const dailyOpenings: Record<string, PPMProject[]> = {};
  filtered.forEach(p => {
    if (isValidDate(p.dateOuverture)) {
      const openingDate = new Date(p.dateOuverture);
      openingDate.setHours(0, 0, 0, 0);
      if (openingDate <= today) {
        if (!dailyOpenings[p.dateOuverture]) dailyOpenings[p.dateOuverture] = [];
        dailyOpenings[p.dateOuverture].push(p);
      }
    }
  });
  const sortedDailyOpenings = Object.entries(dailyOpenings).sort(([a], [b]) => a.localeCompare(b));

  // Compute KPIs from filtered data
  const filteredKpis = {
    totalProjects: filtered.length,
    totalCP: filtered.reduce((s, p) => s + (p.cp || 0), 0),
    totalCE: filtered.reduce((s, p) => s + (p.ce || 0), 0),
    totalBudget: filtered.reduce((s, p) => s + (p.cp || 0) + (p.ce || 0), 0),
    totalEstimation: filtered.reduce((s, p) => s + (p.estimationAdmin || 0), 0),
    totalEngagement: filtered.reduce((s, p) => s + (p.montantEngagement || 0), 0),
    totalEngagementCP: filtered.reduce((s, p) => s + (p.engagementCP || 0), 0),
    totalEngagementCE: filtered.reduce((s, p) => s + (p.engagementCE || 0), 0),
    totalMontantExtrait: filtered.reduce((s, p) => s + (p.montantExtrait || 0), 0),
  };
  // AO Ouvert group: En cours de jugement, Jugé, Engagé, Infructueux, Annulé
  const aoOuvertFilter = (p: Project) => ['En cours de jugement','Jugé','Engagé','Infructueux','Annulé'].includes(p.situationAvancement);
  const aoOuvertCount = filtered.filter(aoOuvertFilter).length;
  const aoOuvertEstimation = filtered.filter(aoOuvertFilter).reduce((s, p) => s + (p.estimationAdmin || 0), 0);
  const aoOuvertEngagement = filtered.filter(aoOuvertFilter).reduce((s, p) => s + (p.montantEngagement || 0), 0);
  const aoOuvertCP = filtered.filter(aoOuvertFilter).reduce((s, p) => s + (p.cp || 0), 0);
  const aoOuvertCE = filtered.filter(aoOuvertFilter).reduce((s, p) => s + (p.ce || 0), 0);
  const aoOuvertEngCP = filtered.filter(aoOuvertFilter).reduce((s, p) => s + (p.engagementCP || 0), 0);
  const aoOuvertEngCE = filtered.filter(aoOuvertFilter).reduce((s, p) => s + (p.engagementCE || 0), 0);
  // AO Restants group: Publié sur PMP, DAO Envoyé au CE, À programmer
  const aoRestantsFilter = (p: Project) => ['Publié sur PMP','DAO Envoyé au CE','A programmer'].includes(p.situationAvancement);
  const aoRestantsCount = filtered.filter(aoRestantsFilter).length;
  const aoRestantsEstimation = filtered.filter(aoRestantsFilter).reduce((s, p) => s + (p.estimationAdmin || 0), 0);
  const aoRestantsCP = filtered.filter(aoRestantsFilter).reduce((s, p) => s + (p.cp || 0), 0);
  const aoRestantsCE = filtered.filter(aoRestantsFilter).reduce((s, p) => s + (p.ce || 0), 0);
  const aoRestantsEngCP = filtered.filter(aoRestantsFilter).reduce((s, p) => s + (p.engagementCP || 0), 0);
  const aoRestantsEngCE = filtered.filter(aoRestantsFilter).reduce((s, p) => s + (p.engagementCE || 0), 0);
  // Programme budget aggregation
  const filteredProgrammeBudget: Record<string, { cp: number; ce: number; estimation: number; engagement: number; montantExtrait: number; count: number }> = {};
  filtered.forEach(p => {
    if (!filteredProgrammeBudget[p.programme]) filteredProgrammeBudget[p.programme] = { cp: 0, ce: 0, estimation: 0, engagement: 0, montantExtrait: 0, count: 0 };
    filteredProgrammeBudget[p.programme].cp += p.cp || 0;
    filteredProgrammeBudget[p.programme].ce += p.ce || 0;
    filteredProgrammeBudget[p.programme].estimation += p.estimationAdmin || 0;
    filteredProgrammeBudget[p.programme].engagement += p.montantEngagement || 0;
    filteredProgrammeBudget[p.programme].count += 1;
  });
  const programmeData = Object.entries(filteredProgrammeBudget).map(([name, d]) => ({
    name,
    cp: Math.round(d.cp),
    ce: Math.round(d.ce),
    estimation: Math.round(d.estimation),
    engagement: Math.round(d.engagement),
    count: d.count,
  }));
  const filteredStatusCount: Record<string, number> = {};
  const filteredStatusBudget: Record<string, { estimation: number; engagement: number; montantExtrait: number }> = {};
  filtered.forEach(p => {
    filteredStatusCount[p.situationAvancement] = (filteredStatusCount[p.situationAvancement] || 0) + 1;
    if (!filteredStatusBudget[p.situationAvancement]) filteredStatusBudget[p.situationAvancement] = { estimation: 0, engagement: 0, montantExtrait: 0 };
    filteredStatusBudget[p.situationAvancement].estimation += p.estimationAdmin || 0;
    filteredStatusBudget[p.situationAvancement].engagement += p.montantEngagement || 0;
    filteredStatusBudget[p.situationAvancement].montantExtrait += p.montantExtrait || 0;
  });
  const filteredEntityBudget: Record<string, { cp: number; ce: number; estimation: number; engagement: number; montantExtrait: number; count: number }> = {};
  filtered.forEach(p => {
    if (!filteredEntityBudget[p.entite]) filteredEntityBudget[p.entite] = { cp: 0, ce: 0, estimation: 0, engagement: 0, montantExtrait: 0, count: 0 };
    filteredEntityBudget[p.entite].cp += p.cp || 0;
    filteredEntityBudget[p.entite].ce += p.ce || 0;
    filteredEntityBudget[p.entite].estimation += p.estimationAdmin || 0;
    filteredEntityBudget[p.entite].engagement += p.montantEngagement || 0;
    filteredEntityBudget[p.entite].montantExtrait += p.montantExtrait || 0;
    filteredEntityBudget[p.entite].count += 1;
  });
  const filteredNatureBudget: Record<string, { cp: number; ce: number; estimation: number; engagement: number; montantExtrait: number; count: number }> = {};
  filtered.forEach(p => {
    if (!filteredNatureBudget[p.natureBudget]) filteredNatureBudget[p.natureBudget] = { cp: 0, ce: 0, estimation: 0, engagement: 0, montantExtrait: 0, count: 0 };
    filteredNatureBudget[p.natureBudget].cp += p.cp || 0;
    filteredNatureBudget[p.natureBudget].ce += p.ce || 0;
    filteredNatureBudget[p.natureBudget].estimation += p.estimationAdmin || 0;
    filteredNatureBudget[p.natureBudget].engagement += p.montantEngagement || 0;
    filteredNatureBudget[p.natureBudget].montantExtrait += p.montantExtrait || 0;
    filteredNatureBudget[p.natureBudget].count += 1;
  });
  const filteredTypeBudget: Record<string, { cp: number; ce: number; estimation: number; engagement: number; montantExtrait: number; count: number }> = {};
  filtered.forEach(p => {
    if (!filteredTypeBudget[p.typeBudget]) filteredTypeBudget[p.typeBudget] = { cp: 0, ce: 0, estimation: 0, engagement: 0, montantExtrait: 0, count: 0 };
    filteredTypeBudget[p.typeBudget].cp += p.cp || 0;
    filteredTypeBudget[p.typeBudget].ce += p.ce || 0;
    filteredTypeBudget[p.typeBudget].estimation += p.estimationAdmin || 0;
    filteredTypeBudget[p.typeBudget].engagement += p.montantEngagement || 0;
    filteredTypeBudget[p.typeBudget].montantExtrait += p.montantExtrait || 0;
    filteredTypeBudget[p.typeBudget].count += 1;
  });
  const filteredSourceBudget: Record<string, { cp: number; ce: number; estimation: number; engagement: number; montantExtrait: number; count: number }> = {};
  filtered.forEach(p => {
    const src = p.sourceFinancement || 'Non spécifié';
    if (!filteredSourceBudget[src]) filteredSourceBudget[src] = { cp: 0, ce: 0, estimation: 0, engagement: 0, montantExtrait: 0, count: 0 };
    filteredSourceBudget[src].cp += p.cp || 0;
    filteredSourceBudget[src].ce += p.ce || 0;
    filteredSourceBudget[src].estimation += p.estimationAdmin || 0;
    filteredSourceBudget[src].engagement += p.montantEngagement || 0;
    filteredSourceBudget[src].montantExtrait += p.montantExtrait || 0;
    filteredSourceBudget[src].count += 1;
  });
  const filteredProjetBudget: Record<string, { cp: number; ce: number; estimation: number; engagement: number; montantExtrait: number; count: number }> = {};
  filtered.forEach(p => {
    const proj = p.projet || 'Non spécifié';
    if (!filteredProjetBudget[proj]) filteredProjetBudget[proj] = { cp: 0, ce: 0, estimation: 0, engagement: 0, montantExtrait: 0, count: 0 };
    filteredProjetBudget[proj].cp += p.cp || 0;
    filteredProjetBudget[proj].ce += p.ce || 0;
    filteredProjetBudget[proj].estimation += p.estimationAdmin || 0;
    filteredProjetBudget[proj].engagement += p.montantEngagement || 0;
    filteredProjetBudget[proj].montantExtrait += p.montantExtrait || 0;
    filteredProjetBudget[proj].count += 1;
  });
  const filteredMonthlyTimeline: Record<string, { count: number; estimation: number; engagement: number }> = {};
  filtered.forEach(p => {
    if (isValidDate(p.dateOuverture)) {
      const month = p.dateOuverture.substring(0, 7);
      if (/^\d{4}-\d{2}$/.test(month)) {
        if (!filteredMonthlyTimeline[month]) filteredMonthlyTimeline[month] = { count: 0, estimation: 0, engagement: 0 };
        filteredMonthlyTimeline[month].count += 1;
        filteredMonthlyTimeline[month].estimation += p.estimationAdmin || 0;
        filteredMonthlyTimeline[month].engagement += p.montantEngagement || 0;
      }
    }
  });
  const filteredEntityEngagementRate: Record<string, number> = {};
  Object.entries(filteredEntityBudget).forEach(([entity, d]) => {
    filteredEntityEngagementRate[entity] = d.estimation > 0 ? Math.round((d.engagement / d.estimation) * 100) : 0;
  });

  /* ── Derived chart data ── */
  const statusData = Object.entries(filteredStatusCount).map(([name, value]) => ({
    name,
    value,
    estimation: Math.round(filteredStatusBudget[name]?.estimation || 0),
    engagement: Math.round(filteredStatusBudget[name]?.engagement || 0),
  }));
  const entityData = Object.entries(filteredEntityBudget).map(([name, d]) => ({
    name,
    cp: Math.round(d.cp),
    ce: Math.round(d.ce),
    estimation: Math.round(d.estimation),
    engagement: Math.round(d.engagement),
    count: d.count,
  }));
  const timelineData = Object.entries(filteredMonthlyTimeline)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, d]) => ({
      month: monthLabel(month),
      estimation: Math.round(d.estimation),
      engagement: Math.round(d.engagement),
      count: d.count,
    }));
  const natureData = Object.entries(filteredNatureBudget).map(([name, d]) => ({
    name,
    cp: Math.round(d.cp),
    ce: Math.round(d.ce),
    estimation: Math.round(d.estimation),
    engagement: Math.round(d.engagement),
    count: d.count,
  }));
  const typeData = Object.entries(filteredTypeBudget).map(([name, d]) => ({
    name,
    cp: Math.round(d.cp),
    ce: Math.round(d.ce),
    estimation: Math.round(d.estimation),
    engagement: Math.round(d.engagement),
    count: d.count,
  }));
  const engagementRateData = Object.entries(filteredEntityEngagementRate).map(([name, rate]) => ({
    name,
    rate,
    estimation: Math.round(filteredEntityBudget[name]?.estimation || 0),
    engagement: Math.round(filteredEntityBudget[name]?.engagement || 0),
  }));

  // Sparkline data for KPI cards
  const timelineEstimations = timelineData.map(d => d.estimation);
  const timelineEngagements = timelineData.map(d => d.engagement);
  const timelineCounts = timelineData.map(d => d.count);

  const hasActiveFilters = filterStatus !== 'all' || filterEntity !== 'all' || filterNature !== 'all' || filterType !== 'all' || filterProgramme !== 'all' || filterProjet !== 'all' || filterSource !== 'all' || filterAttributaire !== 'all';
  const clearAllFilters = () => { setFilterStatus('all'); setFilterEntity('all'); setFilterNature('all'); setFilterType('all'); setFilterProgramme('all'); setFilterProjet('all'); setFilterSource('all'); setFilterAttributaire('all'); setSearchTerm(''); };

  const engagedCount = filteredStatusCount['Engagé'] || 0;
  const judgedCount = filteredStatusCount['Jugé'] || 0;
  const inProgressCount = filteredStatusCount['En cours de jugement'] || 0;
  const pmpCount = filteredStatusCount['Publié sur PMP'] || 0;
  const toProgramCount = filteredStatusCount['A programmer'] || 0;
  const failedCount = (filteredStatusCount['Infructueux'] || 0) + (filteredStatusCount['Annulé'] || 0);
  const completedCount = engagedCount + judgedCount;

  // Rate computations for rate cards
  const ouvertRate = filteredKpis.totalProjects > 0 ? Math.round(ouvertProjects.length / filteredKpis.totalProjects * 100) : 0;
  const jugementRate = filteredKpis.totalProjects > 0 ? Math.round(filtered.filter(p => p.dateJugement).length / filteredKpis.totalProjects * 100) : 0;
  const engagementRate = filteredKpis.totalProjects > 0 ? Math.round(filtered.filter(p => p.montantEngagement && p.montantEngagement > 0).length / filteredKpis.totalProjects * 100) : 0;
  const annuleRate = filteredKpis.totalProjects > 0 ? Math.round((filteredStatusCount['Annulé'] || 0) / filteredKpis.totalProjects * 100) : 0;
  const infructueuxRate = filteredKpis.totalProjects > 0 ? Math.round((filteredStatusCount['Infructueux'] || 0) / filteredKpis.totalProjects * 100) : 0;
  const aProgrammerRate = filteredKpis.totalProjects > 0 ? Math.round((filteredStatusCount['A programmer'] || 0) / filteredKpis.totalProjects * 100) : 0;
  const enCoursJugementRate = filteredKpis.totalProjects > 0 ? Math.round((filteredStatusCount['En cours de jugement'] || 0) / filteredKpis.totalProjects * 100) : 0;
  const publiePpmRate = filteredKpis.totalProjects > 0 ? Math.round((filteredStatusCount['Publié sur PMP'] || 0) / filteredKpis.totalProjects * 100) : 0;
  const daoCeRate = filteredKpis.totalProjects > 0 ? Math.round((filteredStatusCount['DAO Envoyé au CE'] || 0) / filteredKpis.totalProjects * 100) : 0;

  // Entity color mapping for top accent
  const entityColorMap: Record<string, string> = {};
  const entityColors = ['#3b82f6', '#16a34a', '#d97706', '#7c3aed', '#dc2626', '#0891b2', '#be185d', '#ea580c'];
  entities.forEach((e, i) => { entityColorMap[e] = entityColors[i % entityColors.length]; });

  /* ── Rate Card Data (9 cards in PIPELINE_ORDER) ── */
  const rateCards = [
    { label: 'Ouvert', rate: ouvertRate, count: ouvertProjects.length, color: '#3b82f6', icon: <CalendarDays className="w-4 h-4" /> },
    { label: 'En cours de jugement', rate: enCoursJugementRate, count: filteredStatusCount['En cours de jugement'] || 0, color: '#d97706', icon: <Clock className="w-4 h-4" /> },
    { label: 'Jugé', rate: jugementRate, count: filtered.filter(p => p.dateJugement).length, color: '#2563eb', icon: <CheckCircle2 className="w-4 h-4" /> },
    { label: 'Engagé', rate: engagementRate, count: filtered.filter(p => p.montantEngagement && p.montantEngagement > 0).length, color: '#16a34a', icon: <DollarSign className="w-4 h-4" /> },
    { label: 'Infructueux', rate: infructueuxRate, count: filteredStatusCount['Infructueux'] || 0, color: '#dc2626', icon: <XCircle className="w-4 h-4" /> },
    { label: 'Annulé', rate: annuleRate, count: filteredStatusCount['Annulé'] || 0, color: '#991b1b', icon: <XCircle className="w-4 h-4" /> },
    { label: 'Publié sur PMP', rate: publiePpmRate, count: filteredStatusCount['Publié sur PMP'] || 0, color: '#7c3aed', icon: <Activity className="w-4 h-4" /> },
    { label: 'DAO Envoyé au CE', rate: daoCeRate, count: filteredStatusCount['DAO Envoyé au CE'] || 0, color: '#0891b2', icon: <Send className="w-4 h-4" /> },
    { label: 'A programmer', rate: aProgrammerRate, count: filteredStatusCount['A programmer'] || 0, color: '#6b7280', icon: <AlertCircle className="w-4 h-4" /> },
  ];

  // Donut chart data for AO prévus
  const aoPrevusData = statuses.map(s => ({
    name: s,
    value: filteredStatusCount[s] || 0,
    color: statusColor[s] || '#6b7280',
  }));

  /* ── Full-screen sidebar search filter ── */
  const sidebarFiltered = filtered.filter(p =>
    !sidebarSearch ||
    p.objet.toLowerCase().includes(sidebarSearch.toLowerCase()) ||
    p.entite.toLowerCase().includes(sidebarSearch.toLowerCase()) ||
    p.attributaire?.toLowerCase().includes(sidebarSearch.toLowerCase())
  );

  /* ── Full-screen status filter ── */
  const sidebarStatusFiltered = sidebarStatusFilter === 'all'
    ? sidebarFiltered
    : sidebarFiltered.filter(p => p.situationAvancement === sidebarStatusFilter);

  return (
    <div className={`min-h-screen bg-slate-50 transition-opacity duration-500 ${mounted ? 'opacity-100' : 'opacity-0'}`}>
      {/* Impression commune à toutes les interfaces PPM */}
      <style>{`
        @media print {
          html, body { width: 100% !important; height: auto !important; min-height: 0 !important; margin: 0 !important; padding: 0 !important; }
          body { overflow: visible !important; background: #fff !important; }
          aside, .no-print, [class~="print:hidden"] { display: none !important; }
          main { display: block !important; width: 100% !important; max-width: none !important; height: auto !important; min-height: 0 !important; margin: 0 !important; padding: 0 !important; overflow: visible !important; }
          main > div, main section, main article { height: auto !important; min-height: 0 !important; max-height: none !important; overflow: visible !important; }
          [class*="overflow-auto"], [class*="overflow-hidden"], [class*="overflow-x-auto"], [class*="overflow-x-hidden"], [class*="overflow-y-auto"] { overflow: visible !important; max-height: none !important; }
          [class*="sticky"], [class*="fixed"] { position: static !important; }
          table { max-width: 100% !important; border-collapse: collapse !important; }
          thead { display: table-header-group !important; }
          tr, th, td { break-inside: avoid !important; page-break-inside: avoid !important; }
          * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
        }
      `}</style>
      {/* ── Main Layout: Left Sidebar + Content ── */}
      <div className="flex min-h-screen">
        {/* ── Left Black Sidebar ── */}
        <aside className={`print:hidden shrink-0 bg-gradient-to-b from-gray-950 via-gray-900 to-gray-950 text-white flex flex-col border-r border-gray-800 fixed left-0 top-0 h-screen z-40 transition-all duration-300 ease-in-out ${sidebarCollapsed ? 'w-[60px]' : 'w-[220px]'}`}>
          {/* Sidebar Header */}
          <div className={`border-b border-gray-800 transition-all duration-300 ${sidebarCollapsed ? 'px-2 py-4' : 'px-4 py-5'}`}>
            <div className={`flex items-center ${sidebarCollapsed ? 'justify-center' : 'gap-3'}`}>
              <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-blue-500 to-violet-500 flex items-center justify-center shadow-lg shadow-blue-500/30">
                <BarChart3 className="w-4.5 h-4.5 text-white" />
              </div>
              {!sidebarCollapsed && (
              <div>
                <p className="text-sm font-bold text-white tracking-tight">PPM {selectedYear}</p>
                <p className="text-[9px] text-gray-500 uppercase tracking-wider">ORMVAG</p>
              </div>
              )}
            </div>
          </div>
          {/* Toggle Button */}
          <div className={`border-b border-gray-800 flex ${sidebarCollapsed ? 'justify-center px-1' : 'justify-end px-3'} py-2`}>
            <button
              onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
              className="w-7 h-7 rounded-lg bg-gray-800 hover:bg-gray-700 flex items-center justify-center transition-all duration-200 group"
              title={sidebarCollapsed ? 'Ouvrir la barre latérale' : 'Fermer la barre latérale'}
            >
              {sidebarCollapsed ? (
                <ChevronRight className="w-4 h-4 text-gray-400 group-hover:text-white transition-colors" />
              ) : (
                <ChevronLeft className="w-4 h-4 text-gray-400 group-hover:text-white transition-colors" />
              )}
            </button>
          </div>

          {/* Navigation Items */}
          <nav className="flex-1 py-3 px-2 space-y-1">
            {[
              { key: 'dashboard' as const, label: "Vue d'ensemble", icon: <BarChart3 className="w-4.5 h-4.5" /> },
              { key: 'entity' as const, label: 'Par Entité', icon: <Building2 className="w-4.5 h-4.5" /> },
              { key: 'step' as const, label: 'Par Étape', icon: <ClipboardList className="w-4.5 h-4.5" /> },
              { key: 'soumissionnaires' as const, label: 'Soumissionnaires', icon: <Users className="w-4.5 h-4.5" /> },
              { key: 'delais' as const, label: 'Délais', icon: <Timer className="w-4.5 h-4.5" /> },
              { key: 'history' as const, label: 'Historique', icon: <History className="w-4.5 h-4.5" /> },
              { key: 'alerts' as const, label: 'Alertes', icon: <AlertTriangle className="w-4.5 h-4.5" /> },
              { key: 'fiches' as const, label: 'Fiches AO', icon: <FileSearch className="w-4.5 h-4.5" /> },
              { key: 'ged' as const, label: 'GED – Documents AO', icon: <FolderOpen className="w-4.5 h-4.5" /> },
              { key: 'reports' as const, label: 'Rapports', icon: <FileText className="w-4.5 h-4.5" /> },
              { key: 'gestion' as const, label: 'Saisie et gestion PPM', icon: <ClipboardList className="w-4.5 h-4.5" /> },
            ].filter(tab => tab.key !== 'gestion' || isAdmin).map(tab => (
              <button
                key={tab.key}
                onClick={() => setSidebarTab(tab.key)}
                className={`w-full flex items-center ${sidebarCollapsed ? 'justify-center px-0' : 'gap-3 px-3'} py-2.5 rounded-lg text-[13px] font-medium transition-all duration-200 group
                  ${sidebarTab === tab.key
                    ? 'bg-gradient-to-r from-blue-600/90 to-violet-600/90 text-white shadow-lg shadow-blue-500/20'
                    : 'text-gray-400 hover:bg-gray-800/80 hover:text-gray-200'
                  }`}
                title={sidebarCollapsed ? tab.label : undefined}
              >
                <span className={`transition-all duration-200 ${sidebarTab === tab.key ? 'text-white' : 'text-gray-500 group-hover:text-gray-300'}`}>
                  {tab.icon}
                </span>
                {!sidebarCollapsed && <span>{tab.label}</span>}
                {!sidebarCollapsed && sidebarTab === tab.key && (
                  <span className="ml-auto w-1.5 h-1.5 rounded-full bg-white shadow-sm" />
                )}
              </button>
            ))}
          </nav>

          {/* Sidebar Footer */}
          <div className="px-4 py-4 border-t border-gray-800 space-y-2">
            {!sidebarCollapsed && (
            <>
              <div className="flex items-center gap-2 text-[10px] text-gray-500">
                <span className={`w-1.5 h-1.5 rounded-full ${autoRefresh ? 'bg-green-500 animate-pulse' : 'bg-gray-600'}`} />
                {autoRefresh ? 'Auto-sync ON' : 'Sync OFF'}
              </div>
              <LiveClock />
            </>
            )}
            {sidebarCollapsed && (
              <div className="flex justify-center">
                <span className={`w-2 h-2 rounded-full ${autoRefresh ? 'bg-green-500 animate-pulse' : 'bg-gray-600'}`} />
              </div>
            )}
          </div>
        </aside>

        {/* ── Main Content Area ── */}
        <main className={`print:ml-0 flex-1 min-w-0 overflow-x-hidden transition-all duration-300 ease-in-out ${sidebarCollapsed ? 'ml-[60px]' : 'ml-[220px]'}`}>
        {/* ── Compact Top Action Bar ── */}
        <div className="print:hidden sticky top-0 z-30 bg-white/80 backdrop-blur-xl border-b border-slate-200 shadow-sm">
          <div className="px-6 py-2">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-2"><h1 className="text-sm font-bold text-slate-800">Vue d&apos;ensemble PPM {selectedYear}</h1><label className="text-[10px] text-slate-500">Exercice</label><select aria-label="Choisir l’exercice PPM" value={selectedYear} onChange={e => setSelectedYear(Number(e.target.value))} className="h-7 rounded-md border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-700"><option value={2026}>2026</option><option value={2027}>2027</option></select></div>
                <span className="text-[10px] text-slate-400">
                  {data.fileName ? data.fileName.replace(/\.xlsx?$/i, '') : `PPM ${selectedYear}`}
                  {data.fileLastModified && <> · Modifié: {new Date(data.fileLastModified).toLocaleDateString('fr-FR')}</>}
                </span>
                <span className="text-[10px] text-slate-400 flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  Dernière lecture : {new Date(data.lastUpdated).toLocaleString('fr-FR')}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {fileChanged && (
                  <div className="flex items-center gap-1 text-[10px] bg-amber-50 border border-amber-200 text-amber-700 px-2 py-1 rounded-full animate-pulse">
                    <RefreshCw className="w-3 h-3 animate-spin" />
                    Fichier mis à jour
                  </div>
                )}
                {data.dataSaved && (
                  <div className="flex items-center gap-1 text-[10px] bg-green-50 border border-green-200 text-green-700 px-2 py-1 rounded-full">
                    <CheckCircle2 className="w-3 h-3" />
                    Sauvegardé
                  </div>
                )}
                <Button variant="outline" size="sm" onClick={() => setAutoRefresh(!autoRefresh)} className="text-[10px] h-7 rounded-full px-3">
                  {autoRefresh ? 'Pause' : 'Sync'}
                </Button>
                <Button variant="default" size="sm" onClick={() => fetchData(false)} disabled={refreshing} className="text-[10px] h-7 gap-1 rounded-full px-3 bg-gradient-to-r from-blue-600 to-blue-700">
                  <RefreshCw className={`w-3 h-3 ${refreshing ? 'animate-spin' : ''}`} />
                  Actualiser
                </Button>
                {isAdmin && (
                <Button variant="outline" size="sm" onClick={() => setShowUpload(!showUpload)} className="text-[10px] h-7 gap-1 rounded-full px-3 border-blue-200 text-blue-600 hover:bg-blue-50">
                  <Upload className="w-3 h-3" />
                  Charger PPM
                </Button>
                )}
                <Button variant="outline" size="sm" onClick={exportToExcel} className="text-[10px] h-7 gap-1 rounded-full px-3 border-green-200 text-green-600 hover:bg-green-50">
                  <Download className="w-3 h-3" />
                  Export
                </Button>
                <Button variant="outline" size="icon" onClick={() => window.print()} title="Imprimer cette interface" aria-label="Imprimer cette interface" className="h-7 w-7 rounded-full border-slate-200 text-slate-600 hover:bg-indigo-50 hover:text-indigo-700">
                  <Printer className="w-3.5 h-3.5" />
                </Button>
                {/* Role indicator & Logout */}
                <div className="flex items-center gap-2 ml-2 pl-2 border-l border-gray-700">
                  <Badge className={`text-[9px] h-5 border-0 ${isAdmin ? 'bg-violet-500/20 text-violet-300' : 'bg-blue-500/20 text-blue-300'}`}>
                    <Shield className="w-2.5 h-2.5 mr-1" />
                    {isAdmin ? 'Admin' : 'Observateur'}
                  </Badge>
                  <button onClick={() => signOut({ callbackUrl: '/login' })} className="w-6 h-6 rounded-lg bg-gray-800 hover:bg-red-500/20 flex items-center justify-center transition-colors group" title="Déconnexion">
                    <LogOut className="w-3 h-3 text-gray-500 group-hover:text-red-400" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
        {sidebarTab === 'gestion' && isAdmin && data && (
          <PPMManagement selectedYear={selectedYear} onYearChange={setSelectedYear} projects={data.projects} onSaved={async () => { await fetchData(false); }} />
        )}
        {/* ── Full-Screen View 3: Par Étape ── */}
        {sidebarTab === 'step' && (
          <div className="min-h-screen bg-white text-slate-800 animate-fade-in-up">
            {/* Top Bar */}
            <div className="sticky top-0 z-40 bg-white/80 backdrop-blur-xl border-b border-slate-200 shadow-sm">
              <div className="max-w-[1800px] mx-auto px-4 sm:px-6 lg:px-8 py-3">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-amber-500 to-orange-500 flex items-center justify-center">
                      <ClipboardList className="w-4 h-4 text-white" />
                    </div>
                    <div>
                      <h2 className="text-sm font-bold text-slate-800">Par Étape</h2>
                      <p className="text-[10px] text-slate-500">Pipeline d&apos;avancement des AO</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="relative">
                      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                      <Input placeholder="Rechercher..." className="pl-8 h-8 text-xs bg-slate-50 border-slate-200 text-slate-800 placeholder:text-slate-400 w-48" value={sidebarSearch} onChange={(e) => setSidebarSearch(e.target.value)} />
                    <Button
                      onClick={() => window.print()}
                      variant="outline"
                      size="icon"
                      title="Imprimer les rapports"
                      aria-label="Imprimer les rapports"
                      className="h-8 w-8 border-slate-200 text-slate-700 hover:bg-indigo-50 hover:text-indigo-700"
                    >
                      <Printer className="w-4 h-4" />
                    </Button>
                    </div>
                  </div>
                </div>
              </div>
              {/* Filter Bar */}
              <div className="max-w-[1800px] mx-auto px-4 sm:px-6 lg:px-8 pb-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <Select value={filterEntity} onValueChange={setFilterEntity}>
                    <SelectTrigger className="h-7 text-[10px] w-[130px] bg-white border-slate-200"><SelectValue placeholder="Entité" /></SelectTrigger>
                    <SelectContent>{entities.map(e => <SelectItem key={e} value={e} className="text-[10px]"><span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full" style={{backgroundColor: entityColorMap[e]}} />{e}</span></SelectItem>)}<SelectItem value="all" className="text-[10px]">Toutes les entités</SelectItem></SelectContent>
                  </Select>
                  <Select value={filterNature} onValueChange={setFilterNature}>
                    <SelectTrigger className="h-7 text-[10px] w-[120px] bg-white border-slate-200"><SelectValue placeholder="Nature" /></SelectTrigger>
                    <SelectContent>{natures.map(n => <SelectItem key={n} value={n} className="text-[10px]">{n}</SelectItem>)}<SelectItem value="all" className="text-[10px]">Toutes natures</SelectItem></SelectContent>
                  </Select>
                  <Select value={filterType} onValueChange={setFilterType}>
                    <SelectTrigger className="h-7 text-[10px] w-[120px] bg-white border-slate-200"><SelectValue placeholder="Type" /></SelectTrigger>
                    <SelectContent>{types.map(t => <SelectItem key={t} value={t} className="text-[10px]">{t}</SelectItem>)}<SelectItem value="all" className="text-[10px]">Tous types</SelectItem></SelectContent>
                  </Select>
                  <Select value={filterProgramme} onValueChange={setFilterProgramme}>
                    <SelectTrigger className="h-7 text-[10px] w-[120px] bg-white border-slate-200"><SelectValue placeholder="Programme" /></SelectTrigger>
                    <SelectContent>{programmes.map(p => <SelectItem key={p} value={p} className="text-[10px]">{p}</SelectItem>)}<SelectItem value="all" className="text-[10px]">Tous programmes</SelectItem></SelectContent>
                  </Select>
                  <Select value={filterProjet} onValueChange={setFilterProjet}>
                    <SelectTrigger className="h-7 text-[10px] w-[140px] bg-white border-slate-200"><SelectValue placeholder="Projet" /></SelectTrigger>
                    <SelectContent>{projets.map(p => <SelectItem key={p} value={p} className="text-[10px]">{p}</SelectItem>)}<SelectItem value="all" className="text-[10px]">Tous AO</SelectItem></SelectContent>
                  </Select>
                  <Select value={filterSource} onValueChange={setFilterSource}>
                    <SelectTrigger className="h-7 text-[10px] w-[140px] bg-white border-slate-200"><SelectValue placeholder="Source financement" /></SelectTrigger>
                    <SelectContent>{sources.map(s => <SelectItem key={s} value={s} className="text-[10px]">{s}</SelectItem>)}<SelectItem value="all" className="text-[10px]">Toutes sources</SelectItem></SelectContent>
                  </Select>
                  <Select value={filterAttributaire} onValueChange={setFilterAttributaire}>
                    <SelectTrigger className="h-7 text-[10px] w-[160px] bg-white border-slate-200"><SelectValue placeholder="Attributaire" /></SelectTrigger>
                    <SelectContent>{attributaires.map(a => <SelectItem key={a} value={a} className="text-[10px]">{a}</SelectItem>)}<SelectItem value="all" className="text-[10px]">Tous attributaires</SelectItem></SelectContent>
                  </Select>
                  {hasActiveFilters && (
                    <Button variant="ghost" size="sm" onClick={clearAllFilters} className="h-7 text-[10px] text-red-500 hover:text-red-700 hover:bg-red-50 gap-1">
                      <X className="w-3 h-3" />Réinitialiser
                    </Button>
                  )}
                  <span className="text-[10px] text-slate-400 ml-auto">{filtered.length} / {projects.length} AO</span>
                </div>
              </div>
            </div>
            {/* Content */}
            <div className="max-w-[1800px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
              {/* Visual Pipeline */}
              <div className="bg-white rounded-xl shadow-sm border border-slate-100 p-5">
                <h3 className="text-sm font-semibold text-slate-700 mb-4">Pipeline des AO</h3>
                <div className="flex flex-col sm:flex-row items-stretch gap-3">
                  {PIPELINE_ORDER.map((stage, i) => {
                    const dataStatus = PIPELINE_STATUS_MAP[stage] || stage;
                    const count = stage === 'Ouvert' ? ouvertProjects.length : (filteredStatusCount[dataStatus] || 0);
                    const estim = stage === 'Ouvert' ? ouvertProjects.reduce((s,p) => s + (p.estimationAdmin || 0), 0) : (filteredStatusBudget[dataStatus]?.estimation || 0);
                    const engag = stage === 'Ouvert' ? ouvertProjects.reduce((s,p) => s + (p.montantEngagement || 0), 0) : (filteredStatusBudget[dataStatus]?.engagement || 0);
                    const pct = filteredKpis.totalProjects > 0 ? Math.round(count / filteredKpis.totalProjects * 100) : 0;
                    const color = statusColor[stage] || statusColor[dataStatus] || '#6b7280';
                    const isFailed = stage === 'Infructueux' || stage === 'Annulé';
                    return (
                      <div key={stage} className="flex-1 min-w-0">
                        <div className={`relative rounded-xl p-4 text-center hover:shadow-md transition-all duration-200 ${isFailed ? 'bg-red-50/50 border border-red-200' : 'bg-slate-50 border border-slate-200'}`} style={{ borderTop: `4px solid ${color}` }}>
                          <div className="w-8 h-8 mx-auto rounded-lg flex items-center justify-center text-white shadow-sm mb-2" style={{ backgroundColor: color }}>
                            {statusIcon[stage] || statusIcon[dataStatus] || <ClipboardList className="w-4 h-4" />}
                          </div>
                          <p className={`text-[10px] font-semibold leading-tight ${isFailed ? 'text-red-700' : 'text-slate-700'}`}>{stage}</p>
                          <p className={`text-xl font-bold mt-1 ${isFailed ? 'text-red-800' : 'text-slate-800'}`}>{count}</p>
                          <p className={`text-[10px] ${isFailed ? 'text-red-500' : 'text-slate-500'}`}>{pct}% du total</p>
                          <div className="mt-2 space-y-0.5">
                            <p className="text-[9px] text-blue-600">Estim: {fmtM(estim)}</p>
                            <p className="text-[9px] text-green-600">Engagé: {fmtM(engag)}</p>
                          </div>
                          {i < PIPELINE_ORDER.length - 1 && <div className="hidden sm:block absolute -right-2 top-1/2 -translate-y-1/2 z-10 text-slate-300">→</div>}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Detailed expandable sections per status */}
              <div className="space-y-3">
                {Object.entries(filteredStatusCount).sort(([a],[b]) => {
                  const aIdx = PIPELINE_ORDER.findIndex(p => (PIPELINE_STATUS_MAP[p] || p) === a);
                  const bIdx = PIPELINE_ORDER.findIndex(p => (PIPELINE_STATUS_MAP[p] || p) === b);
                  const aOrder = aIdx >= 0 ? aIdx : PIPELINE_ORDER.length;
                  const bOrder = bIdx >= 0 ? bIdx : PIPELINE_ORDER.length;
                  return aOrder - bOrder;
                }).map(([status, count]) => {
                  const statusProjects = filtered.filter(p => p.situationAvancement === status);
                  const isExpanded = expandedAO === -(Object.keys(filteredStatusCount).indexOf(status) + 100);
                  return (
                    <div key={status} className="bg-white rounded-xl shadow-sm border border-slate-100 overflow-hidden" style={{ borderLeftWidth: '4px', borderLeftColor: statusColor[status] || '#6b7280' }}>
                      <div className="px-5 py-3 flex items-center justify-between cursor-pointer hover:bg-slate-50/50 transition-colors" onClick={() => setExpandedAO(isExpanded ? null : -(Object.keys(filteredStatusCount).indexOf(status) + 100))}>
                        <div className="flex items-center gap-3">
                          <div className="w-7 h-7 rounded-lg flex items-center justify-center text-white shadow-sm" style={{ backgroundColor: statusColor[status] || '#6b7280' }}>{statusIcon[status]}</div>
                          <div>
                            <h3 className="text-sm font-semibold text-slate-800">{status}</h3>
                            <p className="text-[10px] text-slate-500">{count} AO · Estim: {fmtM(filteredStatusBudget[status]?.estimation || 0)} · Engagé: {fmtM(filteredStatusBudget[status]?.engagement || 0)}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge className="text-[9px] h-5 border-0 text-white" style={{ backgroundColor: statusColor[status] || '#6b7280' }}>{count}</Badge>
                          {isExpanded ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
                        </div>
                      </div>
                      {isExpanded && (
                        <div className="border-t border-slate-100">
                          <div className="overflow-x-auto">
                            <table className="w-full text-xs">
                              <thead>
                                <tr className="bg-slate-50 border-b border-slate-100 text-[9px] text-slate-500 uppercase tracking-wider">
                                  <th className="px-3 py-2 text-center w-12">N° AO</th>
                                  <th className="px-3 py-2 text-left">Objet</th>
                                  <th className="px-3 py-2 text-left">Statut</th>
                                  <th className="px-3 py-2 text-left">Attributaire</th>
                                  <th className="px-3 py-2 text-right">CP</th>
                                  <th className="px-3 py-2 text-right">CE</th>
                                  <th className="px-3 py-2 text-right">Estimation</th><th className="px-3 py-2 text-right">Montant extrait</th>
                                  <th className="px-3 py-2 text-center">Ouv. Plis</th>
                                  <th className="px-3 py-2 text-center">Jugement</th>
                                  <th className="px-3 py-2 text-center">Engagé le</th>
                                  <th className="px-3 py-2 text-center">N° Marché</th>
                                  <th className="px-3 py-2 text-right">Eng. Total</th>
                                  <th className="px-3 py-2 text-right">Eng. CP</th>
                                  <th className="px-3 py-2 text-right">Eng. CE</th>
                                </tr>
                              </thead>
                              <tbody>
                                {statusProjects.map(p => (
                                  <tr key={p.id} className="border-b border-slate-50 hover:bg-slate-50/50 transition-colors">
                                    <td className="px-3 py-2 text-center text-slate-600 font-mono text-[10px]" title={exAOTitle(p.numAO) || undefined}>{p.numAO || '—'}{String(p.numAO || '').includes('ex') && <span className="text-[7px] opacity-50 ml-0.5">↻</span>}</td>
                                    <td className="px-3 py-2 text-slate-700 min-w-[200px]">{p.objet}</td>
                                    <td className="px-3 py-2 text-center"><Badge className="text-[8px] h-4 gap-0.5 font-semibold border-0 text-white shadow-sm whitespace-nowrap" style={{ backgroundColor: statusColor[p.situationAvancement] || '#6b7280' }}>{p.situationAvancement}</Badge></td>
                                    <td className="px-3 py-2 text-left text-[10px] font-medium text-emerald-700 min-w-[150px]">{p.attributaire || '—'}</td>
                                    <td className="px-3 py-2 text-right text-slate-700">{p.cp ? fmtM(p.cp) : '—'}</td>
                                    <td className="px-3 py-2 text-right text-slate-700">{p.ce ? fmtM(p.ce) : '—'}</td>
                                    <td className="px-3 py-2 text-right text-blue-700">{p.estimationAdmin ? fmtM(p.estimationAdmin) : '—'}</td><td className="px-3 py-2 text-right font-semibold text-amber-700">{p.montantExtrait ? fmtM(p.montantExtrait) : '—'}</td>
                                    <td className="px-3 py-2 text-center font-mono text-[10px] text-slate-600">{p.dateOuverture || '—'}</td>
                                    <td className="px-3 py-2 text-center font-mono text-[10px] text-slate-600">{p.dateJugement || '—'}</td>
                                    <td className="px-3 py-2 text-center font-mono text-[10px] text-slate-600">{p.dateEngagement || '—'}</td>
                                    <td className="px-3 py-2 text-center font-mono text-[10px] text-slate-600">{p.numMarche || '—'}</td>
                                    <td className="px-3 py-2 text-right text-green-700">{p.montantEngagement ? fmtM(p.montantEngagement) : '—'}</td>
                                    <td className="px-3 py-2 text-right text-violet-700">{p.engagementCP ? fmtM(p.engagementCP) : '—'}</td>
                                    <td className="px-3 py-2 text-right text-cyan-700">{p.engagementCE ? fmtM(p.engagementCE) : '—'}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* ── Full-Screen View 2: Par Entité ── */}
        {sidebarTab === 'entity' && (
          <div className="min-h-screen bg-white text-slate-800 animate-fade-in-up">
            {/* Top Bar */}
            <div className="sticky top-0 z-40 bg-white/80 backdrop-blur-xl border-b border-slate-200 shadow-sm">
              <div className="max-w-[1800px] mx-auto px-4 sm:px-6 lg:px-8 py-3">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-green-500 to-emerald-500 flex items-center justify-center">
                      <Building2 className="w-4 h-4 text-white" />
                    </div>
                    <div>
                      <h2 className="text-sm font-bold text-slate-800">Par Entité</h2>
                      <p className="text-[10px] text-slate-500">Détail des AO par entité</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="relative">
                      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                      <Input placeholder="Rechercher..." className="pl-8 h-8 text-xs bg-slate-50 border-slate-200 text-slate-800 placeholder:text-slate-400 w-48" value={sidebarSearch} onChange={(e) => setSidebarSearch(e.target.value)} />
                    </div>
                  </div>
                </div>
              </div>
              {/* Filter Bar */}
              <div className="max-w-[1800px] mx-auto px-4 sm:px-6 lg:px-8 pb-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <Select value={filterStatus} onValueChange={setFilterStatus}>
                    <SelectTrigger className="h-7 text-[10px] w-[140px] bg-white border-slate-200"><SelectValue placeholder="Statut" /></SelectTrigger>
                    <SelectContent>{statuses.map(s => <SelectItem key={s} value={s} className="text-[10px]"><span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full" style={{backgroundColor: statusColor[s]}} />{s}</span></SelectItem>)}<SelectItem value="all" className="text-[10px]">Tous les statuts</SelectItem></SelectContent>
                  </Select>
                  <Select value={filterNature} onValueChange={setFilterNature}>
                    <SelectTrigger className="h-7 text-[10px] w-[120px] bg-white border-slate-200"><SelectValue placeholder="Nature" /></SelectTrigger>
                    <SelectContent>{natures.map(n => <SelectItem key={n} value={n} className="text-[10px]">{n}</SelectItem>)}<SelectItem value="all" className="text-[10px]">Toutes natures</SelectItem></SelectContent>
                  </Select>
                  <Select value={filterType} onValueChange={setFilterType}>
                    <SelectTrigger className="h-7 text-[10px] w-[120px] bg-white border-slate-200"><SelectValue placeholder="Type" /></SelectTrigger>
                    <SelectContent>{types.map(t => <SelectItem key={t} value={t} className="text-[10px]">{t}</SelectItem>)}<SelectItem value="all" className="text-[10px]">Tous types</SelectItem></SelectContent>
                  </Select>
                  <Select value={filterProgramme} onValueChange={setFilterProgramme}>
                    <SelectTrigger className="h-7 text-[10px] w-[120px] bg-white border-slate-200"><SelectValue placeholder="Programme" /></SelectTrigger>
                    <SelectContent>{programmes.map(p => <SelectItem key={p} value={p} className="text-[10px]">{p}</SelectItem>)}<SelectItem value="all" className="text-[10px]">Tous programmes</SelectItem></SelectContent>
                  </Select>
                  <Select value={filterProjet} onValueChange={setFilterProjet}>
                    <SelectTrigger className="h-7 text-[10px] w-[140px] bg-white border-slate-200"><SelectValue placeholder="Projet" /></SelectTrigger>
                    <SelectContent>{projets.map(p => <SelectItem key={p} value={p} className="text-[10px]">{p}</SelectItem>)}<SelectItem value="all" className="text-[10px]">Tous AO</SelectItem></SelectContent>
                  </Select>
                  <Select value={filterSource} onValueChange={setFilterSource}>
                    <SelectTrigger className="h-7 text-[10px] w-[140px] bg-white border-slate-200"><SelectValue placeholder="Source financement" /></SelectTrigger>
                    <SelectContent>{sources.map(s => <SelectItem key={s} value={s} className="text-[10px]">{s}</SelectItem>)}<SelectItem value="all" className="text-[10px]">Toutes sources</SelectItem></SelectContent>
                  </Select>
                  <Select value={filterAttributaire} onValueChange={setFilterAttributaire}>
                    <SelectTrigger className="h-7 text-[10px] w-[160px] bg-white border-slate-200"><SelectValue placeholder="Attributaire" /></SelectTrigger>
                    <SelectContent>{attributaires.map(a => <SelectItem key={a} value={a} className="text-[10px]">{a}</SelectItem>)}<SelectItem value="all" className="text-[10px]">Tous attributaires</SelectItem></SelectContent>
                  </Select>
                  {hasActiveFilters && (
                    <Button variant="ghost" size="sm" onClick={clearAllFilters} className="h-7 text-[10px] text-red-500 hover:text-red-700 hover:bg-red-50 gap-1">
                      <X className="w-3 h-3" />Réinitialiser
                    </Button>
                  )}
                  <span className="text-[10px] text-slate-400 ml-auto">{filtered.length} / {projects.length} AO</span>
                </div>
              </div>
            </div>
            {/* Content */}
            <div className="max-w-[1800px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-3">
              {Object.entries(filteredEntityBudget).sort(([,a],[,b]) => b.estimation - a.estimation).map(([entity, d]) => {
                const entityProjects = filtered.filter(p => p.entite === entity);
                const accentColor = entityColorMap[entity] || '#3b82f6';
                const engRate = filteredEntityEngagementRate[entity];
                const isExpanded = expandedAO === -(entities.indexOf(entity) + 200);
                return (
                  <div key={entity} className="bg-white rounded-xl shadow-sm border border-slate-100 overflow-hidden" style={{ borderLeftWidth: '4px', borderLeftColor: accentColor }}>
                    <div className="px-5 py-3 flex items-center justify-between cursor-pointer hover:bg-slate-50/50 transition-colors" onClick={() => setExpandedAO(isExpanded ? null : -(entities.indexOf(entity) + 200))}>
                      <div className="flex items-center gap-3">
                        <div className="w-7 h-7 rounded-lg flex items-center justify-center text-white shadow-sm" style={{ backgroundColor: accentColor }}>
                          <Building2 className="w-3.5 h-3.5" />
                        </div>
                        <div>
                          <h3 className="text-sm font-semibold text-slate-800">{entity}</h3>
                          <p className="text-[10px] text-slate-500">{d.count} AO · Estim: {fmtM(d.estimation)} · Engagé: {fmtM(d.engagement)} · Taux: {engRate}%</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge className="text-[9px] h-5 border-0 text-white" style={{ backgroundColor: accentColor }}>{d.count}</Badge>
                        {isExpanded ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
                      </div>
                    </div>
                    {isExpanded && (
                      <div className="border-t border-slate-100">
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs">
                            <thead>
                              <tr className="bg-slate-50 border-b border-slate-100 text-[9px] text-slate-500 uppercase tracking-wider">
                                <th className="px-3 py-2 text-center w-12">N° AO</th>
                                <th className="px-3 py-2 text-left">Objet</th>
                                <th className="px-3 py-2 text-left">Statut</th>
                                <th className="px-3 py-2 text-left">Attributaire</th>
                                <th className="px-3 py-2 text-right">CP</th>
                                <th className="px-3 py-2 text-right">CE</th>
                                <th className="px-3 py-2 text-right">Estimation</th><th className="px-3 py-2 text-right">Montant extrait</th>
                                <th className="px-3 py-2 text-center">Ouv. Plis</th>
                                <th className="px-3 py-2 text-center">Jugement</th>
                                <th className="px-3 py-2 text-center">Engagé le</th>
                                <th className="px-3 py-2 text-center">N° Marché</th>
                                <th className="px-3 py-2 text-right">Eng. Total</th>
                                <th className="px-3 py-2 text-right">Eng. CP</th>
                                <th className="px-3 py-2 text-right">Eng. CE</th>
                              </tr>
                            </thead>
                            <tbody>
                              {entityProjects.map(p => (
                                <tr key={p.id} className="border-b border-slate-50 hover:bg-slate-50/50 transition-colors">
                                  <td className="px-3 py-2 text-center text-slate-600 font-mono text-[10px]" title={exAOTitle(p.numAO) || undefined}>{p.numAO || '—'}{String(p.numAO || '').includes('ex') && <span className="text-[7px] opacity-50 ml-0.5">↻</span>}</td>
                                  <td className="px-3 py-2 text-slate-700 min-w-[200px]">{p.objet}</td>
                                  <td className="px-3 py-2 text-center"><Badge className="text-[8px] h-4 gap-0.5 font-semibold border-0 text-white shadow-sm whitespace-nowrap" style={{ backgroundColor: statusColor[p.situationAvancement] || '#6b7280' }}>{p.situationAvancement}</Badge></td>
                                  <td className="px-3 py-2 text-left text-[10px] font-medium text-emerald-700 min-w-[150px]">{p.attributaire || '—'}</td>
                                  <td className="px-3 py-2 text-right text-slate-700">{p.cp ? fmtM(p.cp) : '—'}</td>
                                  <td className="px-3 py-2 text-right text-slate-700">{p.ce ? fmtM(p.ce) : '—'}</td>
                                  <td className="px-3 py-2 text-right text-blue-700">{p.estimationAdmin ? fmtM(p.estimationAdmin) : '—'}</td><td className="px-3 py-2 text-right font-semibold text-amber-700">{p.montantExtrait ? fmtM(p.montantExtrait) : '—'}</td>
                                  <td className="px-3 py-2 text-center font-mono text-[10px] text-slate-600">{p.dateOuverture || '—'}</td>
                                  <td className="px-3 py-2 text-center font-mono text-[10px] text-slate-600">{p.dateJugement || '—'}</td>
                                  <td className="px-3 py-2 text-center font-mono text-[10px] text-slate-600">{p.dateEngagement || '—'}</td>
                                  <td className="px-3 py-2 text-center font-mono text-[10px] text-slate-600">{p.numMarche || '—'}</td>
                                  <td className="px-3 py-2 text-right text-green-700">{p.montantEngagement ? fmtM(p.montantEngagement) : '—'}</td>
                                  <td className="px-3 py-2 text-right text-violet-700">{p.engagementCP ? fmtM(p.engagementCP) : '—'}</td>
                                  <td className="px-3 py-2 text-right text-cyan-700">{p.engagementCE ? fmtM(p.engagementCE) : '—'}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ── Full-Screen View 4: Historique ── */}
        {sidebarTab === 'history' && (
          <div className="min-h-screen bg-white text-slate-800 animate-fade-in-up">
            {/* Top Bar */}
            <div className="sticky top-0 z-40 bg-white/80 backdrop-blur-xl border-b border-slate-200 shadow-sm">
              <div className="max-w-[1800px] mx-auto px-4 sm:px-6 lg:px-8 py-3">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-violet-500 to-purple-500 flex items-center justify-center">
                      <History className="w-4 h-4 text-white" />
                    </div>
                    <div>
                      <h2 className="text-sm font-bold text-slate-800">Historique Ouvertures Plis</h2>
                      <p className="text-[10px] text-slate-500">{sortedDailyOpenings.length} jours d&apos;ouverture</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="relative">
                      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                      <Input placeholder="Rechercher..." className="pl-8 h-8 text-xs bg-slate-50 border-slate-200 text-slate-800 placeholder:text-slate-400 w-48" value={sidebarSearch} onChange={(e) => setSidebarSearch(e.target.value)} />
                    </div>
                  </div>
                </div>
              </div>
              {/* Filter Bar */}
              <div className="max-w-[1800px] mx-auto px-4 sm:px-6 lg:px-8 pb-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <Select value={filterEntity} onValueChange={setFilterEntity}>
                    <SelectTrigger className="h-7 text-[10px] w-[130px] bg-white border-slate-200"><SelectValue placeholder="Entité" /></SelectTrigger>
                    <SelectContent>{entities.map(e => <SelectItem key={e} value={e} className="text-[10px]"><span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full" style={{backgroundColor: entityColorMap[e]}} />{e}</span></SelectItem>)}<SelectItem value="all" className="text-[10px]">Toutes les entités</SelectItem></SelectContent>
                  </Select>
                  <Select value={filterStatus} onValueChange={setFilterStatus}>
                    <SelectTrigger className="h-7 text-[10px] w-[140px] bg-white border-slate-200"><SelectValue placeholder="Statut" /></SelectTrigger>
                    <SelectContent>{statuses.map(s => <SelectItem key={s} value={s} className="text-[10px]"><span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full" style={{backgroundColor: statusColor[s]}} />{s}</span></SelectItem>)}<SelectItem value="all" className="text-[10px]">Tous les statuts</SelectItem></SelectContent>
                  </Select>
                  <Select value={filterNature} onValueChange={setFilterNature}>
                    <SelectTrigger className="h-7 text-[10px] w-[120px] bg-white border-slate-200"><SelectValue placeholder="Nature" /></SelectTrigger>
                    <SelectContent>{natures.map(n => <SelectItem key={n} value={n} className="text-[10px]">{n}</SelectItem>)}<SelectItem value="all" className="text-[10px]">Toutes natures</SelectItem></SelectContent>
                  </Select>
                  <Select value={filterType} onValueChange={setFilterType}>
                    <SelectTrigger className="h-7 text-[10px] w-[120px] bg-white border-slate-200"><SelectValue placeholder="Type" /></SelectTrigger>
                    <SelectContent>{types.map(t => <SelectItem key={t} value={t} className="text-[10px]">{t}</SelectItem>)}<SelectItem value="all" className="text-[10px]">Tous types</SelectItem></SelectContent>
                  </Select>
                  <Select value={filterProgramme} onValueChange={setFilterProgramme}>
                    <SelectTrigger className="h-7 text-[10px] w-[120px] bg-white border-slate-200"><SelectValue placeholder="Programme" /></SelectTrigger>
                    <SelectContent>{programmes.map(p => <SelectItem key={p} value={p} className="text-[10px]">{p}</SelectItem>)}<SelectItem value="all" className="text-[10px]">Tous programmes</SelectItem></SelectContent>
                  </Select>
                  <Select value={filterProjet} onValueChange={setFilterProjet}>
                    <SelectTrigger className="h-7 text-[10px] w-[140px] bg-white border-slate-200"><SelectValue placeholder="Projet" /></SelectTrigger>
                    <SelectContent>{projets.map(p => <SelectItem key={p} value={p} className="text-[10px]">{p}</SelectItem>)}<SelectItem value="all" className="text-[10px]">Tous AO</SelectItem></SelectContent>
                  </Select>
                  <Select value={filterSource} onValueChange={setFilterSource}>
                    <SelectTrigger className="h-7 text-[10px] w-[140px] bg-white border-slate-200"><SelectValue placeholder="Source financement" /></SelectTrigger>
                    <SelectContent>{sources.map(s => <SelectItem key={s} value={s} className="text-[10px]">{s}</SelectItem>)}<SelectItem value="all" className="text-[10px]">Toutes sources</SelectItem></SelectContent>
                  </Select>
                  <Select value={filterAttributaire} onValueChange={setFilterAttributaire}>
                    <SelectTrigger className="h-7 text-[10px] w-[160px] bg-white border-slate-200"><SelectValue placeholder="Attributaire" /></SelectTrigger>
                    <SelectContent>{attributaires.map(a => <SelectItem key={a} value={a} className="text-[10px]">{a}</SelectItem>)}<SelectItem value="all" className="text-[10px]">Tous attributaires</SelectItem></SelectContent>
                  </Select>
                  {hasActiveFilters && (
                    <Button variant="ghost" size="sm" onClick={clearAllFilters} className="h-7 text-[10px] text-red-500 hover:text-red-700 hover:bg-red-50 gap-1">
                      <X className="w-3 h-3" />Réinitialiser
                    </Button>
                  )}
                  <span className="text-[10px] text-slate-400 ml-auto">{filtered.length} / {projects.length} AO</span>
                </div>
              </div>
            </div>

            {/* Summary Stats */}
            <div className="max-w-[1800px] mx-auto px-4 sm:px-6 lg:px-8 py-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
                <div className="bg-white rounded-xl p-4 shadow-sm border border-slate-100 flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-violet-50 flex items-center justify-center"><CalendarDays className="w-5 h-5 text-violet-500" /></div>
                  <div><p className="text-2xl font-bold text-slate-800">{sortedDailyOpenings.length}</p><p className="text-[10px] text-slate-500">Jours d&apos;ouverture</p></div>
                </div>
                <div className="bg-white rounded-xl p-4 shadow-sm border border-slate-100 flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 flex items-center justify-center"><FileText className="w-5 h-5 text-blue-500" /></div>
                  <div><p className="text-2xl font-bold text-slate-800">{filtered.filter(p => p.dateOuverture).length}</p><p className="text-[10px] text-slate-500">Total AO avec date</p></div>
                </div>
                <div className="bg-white rounded-xl p-4 shadow-sm border border-slate-100 flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-green-50 flex items-center justify-center"><DollarSign className="w-5 h-5 text-green-500" /></div>
                  <div><p className="text-2xl font-bold text-slate-800 mdh-lg">{fmtM(filtered.filter(p => p.dateOuverture).reduce((s, p) => s + (p.estimationAdmin || 0), 0))}</p><p className="text-[10px] text-slate-500">Estimation totale (DH)</p></div>
                </div>
              </div>

              {/* Vertical Timeline */}
              {sortedDailyOpenings.length === 0 && (
                <div className="text-center py-16"><CalendarDays className="w-12 h-12 text-slate-300 mx-auto mb-3" /><p className="text-sm text-slate-400">Aucune date d&apos;ouverture trouvée</p></div>
              )}
              <div className="relative pl-8">
                <div className="absolute left-[11px] top-0 bottom-0 w-[2px] bg-gradient-to-b from-violet-400 via-blue-400 to-slate-200" />
                {sortedDailyOpenings.map(([date, projectsList]) => {
                  const totalEstim = projectsList.reduce((s, p) => s + (p.estimationAdmin || 0), 0);
                  const totalEngag = projectsList.reduce((s, p) => s + (p.montantEngagement || 0), 0);
                  const engRatio = totalEstim > 0 ? Math.round((totalEngag / totalEstim) * 100) : 0;
                  return (
                    <div key={date} className="relative mb-6">
                      <div className="absolute -left-8 top-2 w-6 h-6 rounded-full bg-white border-2 border-violet-400 flex items-center justify-center z-10 shadow-sm">
                        <div className="w-2.5 h-2.5 rounded-full bg-gradient-to-br from-violet-400 to-blue-400" />
                      </div>
                      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden ml-4">
                        <div className="bg-gradient-to-r from-violet-50 to-blue-50 px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                          <div className="flex items-center gap-2"><CalendarDays className="w-4 h-4 text-violet-500" /><span className="text-sm font-bold text-slate-800">{date}</span></div>
                          <div className="flex items-center gap-3">
                            <Badge className="text-[9px] h-5 bg-violet-100 text-violet-700 border-violet-200 border hover:bg-violet-200">{projectsList.length} AO</Badge>
                            <span className="text-[10px] text-slate-500">Estim: <strong className="text-blue-600">{fmtM(totalEstim)}</strong></span>
                            <span className="text-[10px] text-slate-500">Engagé: <strong className="text-green-600">{engRatio}%</strong></span>
                          </div>
                        </div>
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs">
                            <thead><tr className="bg-slate-50 border-b border-slate-100 text-[9px] text-slate-500 uppercase tracking-wider">
                              <th className="px-3 py-2 text-center w-12">N° AO</th><th className="px-3 py-2 text-left">Objet</th><th className="px-3 py-2 text-left">Statut</th><th className="px-3 py-2 text-left">Attributaire</th><th className="px-3 py-2 text-right">CP</th><th className="px-3 py-2 text-right">CE</th><th className="px-3 py-2 text-right">Estimation</th><th className="px-3 py-2 text-right">Montant extrait</th><th className="px-3 py-2 text-center">Ouv. Plis</th><th className="px-3 py-2 text-center">Jugement</th><th className="px-3 py-2 text-center">Engagé le</th><th className="px-3 py-2 text-center">N° Marché</th><th className="px-3 py-2 text-right">Eng. Total</th><th className="px-3 py-2 text-right">Eng. CP</th><th className="px-3 py-2 text-right">Eng. CE</th>
                            </tr></thead>
                            <tbody>
                              {projectsList.map(p => (
                                <tr key={p.id} className="border-b border-slate-50 hover:bg-slate-50/50 transition-colors cursor-pointer" onClick={() => { setSidebarTab('dashboard'); setTimeout(() => setExpandedAO(p.id), 100); }}>
                                  <td className="px-3 py-2 text-center text-slate-600 font-mono text-[10px]" title={exAOTitle(p.numAO) || undefined}>{p.numAO || '—'}{String(p.numAO || '').includes('ex') && <span className="text-[7px] opacity-50 ml-0.5">↻</span>}</td>
                                  <td className="px-3 py-2 text-slate-700 min-w-[200px]">{p.objet}</td>
                                  <td className="px-3 py-2 text-center"><Badge className="text-[8px] h-4 gap-0.5 font-semibold border-0 text-white shadow-sm whitespace-nowrap" style={{ backgroundColor: statusColor[p.situationAvancement] || '#6b7280' }}>{p.situationAvancement}</Badge></td>
                                  <td className="px-3 py-2 text-left text-[10px] font-medium text-emerald-700">{p.attributaire || '—'}</td>
                                  <td className="px-3 py-2 text-right text-slate-700">{p.cp ? fmtM(p.cp) : '—'}</td>
                                  <td className="px-3 py-2 text-right text-slate-700">{p.ce ? fmtM(p.ce) : '—'}</td>
                                  <td className="px-3 py-2 text-right text-blue-700">{p.estimationAdmin ? fmtM(p.estimationAdmin) : '—'}</td><td className="px-3 py-2 text-right font-semibold text-amber-700">{p.montantExtrait ? fmtM(p.montantExtrait) : '—'}</td>
                                  <td className="px-3 py-2 text-center font-mono text-[10px] text-slate-600">{p.dateOuverture || '—'}</td>
                                  <td className="px-3 py-2 text-center font-mono text-[10px] text-slate-600">{p.dateJugement || '—'}</td>
                                  <td className="px-3 py-2 text-center font-mono text-[10px] text-slate-600">{p.dateEngagement || '—'}</td>
                                  <td className="px-3 py-2 text-center font-mono text-[10px] text-slate-600">{p.numMarche || '—'}</td>
                                  <td className="px-3 py-2 text-right text-green-700">{p.montantEngagement ? fmtM(p.montantEngagement) : '—'}</td>
                                  <td className="px-3 py-2 text-right text-violet-700">{p.engagementCP ? fmtM(p.engagementCP) : '—'}</td>
                                  <td className="px-3 py-2 text-right text-cyan-700">{p.engagementCE ? fmtM(p.engagementCE) : '—'}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* ── Full-Screen View: Soumissionnaires ── */}
        {sidebarTab === 'soumissionnaires' && (
          <div className="min-h-screen bg-slate-50 text-slate-800 animate-fade-in-up">
            <div className="px-6 pt-6"><SoumissionnairesManagement year={selectedYear} onChanged={fetchSoumissionnaires} /></div>
            {/* Header */}
            <div className="bg-gradient-to-r from-indigo-600 to-violet-600 px-6 py-5 text-white">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl bg-white/20 flex items-center justify-center">
                    <Users className="w-6 h-6" />
                  </div>
                  <div>
                    <h1 className="text-xl font-bold">Soumissionnaires</h1>
                    <p className="text-xs text-indigo-200">Résultats des Séances d&apos;Ouverture</p>
                  </div>
                  {soumissionnaireData && Object.keys(soumissionnaireData.projets).length > 0 && (
                    <div className="flex items-center gap-2 ml-4">
                      <Badge className="bg-white/20 text-white border-0 text-xs">
                        {soumissionnaireData.totalProjets} AO
                      </Badge>
                      <Badge className="bg-white/20 text-white border-0 text-xs">
                        <Users className="w-3 h-3 mr-1" /> {soumissionnaireData.totalSoumissionnaires} soumissionnaires
                      </Badge>
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {isAdmin && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs text-white hover:text-indigo-600 hover:bg-white border-white/30 hover:border-white bg-transparent gap-1.5"
                    onClick={() => setShowSoumUpload(!showSoumUpload)}
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {showSoumUpload ? 'Fermer upload' : 'Mettre à jour'}
                  </Button>
                  )}
                  <Button onClick={() => setSidebarTab('dashboard')} variant="outline" size="sm" className="h-8 text-xs text-white hover:text-indigo-600 hover:bg-white border-white/30 hover:border-white bg-transparent gap-1.5">
                    <BarChart3 className="w-3.5 h-3.5" />Vue d&apos;ensemble
                  </Button>
                </div>
              </div>
            </div>

            <div className="px-6 py-6 space-y-5">
        {/* ── Classement des attributaires ── */}
        <Card className="border-0 shadow-md glass-card">
          <CardContent className="p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-slate-800">Classement des entreprises attributaires — {selectedYear}</h3>
                <p className="text-xs text-slate-500">Nombre d'AO attribués et montant extrait cumulé, selon les données disponibles</p>
              </div>
              <Badge variant="outline">{classementAttributaires.length} attributaires</Badge>
            </div>
            {classementAttributaires.length ? (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="border-b text-left text-[10px] uppercase tracking-wide text-slate-400"><th className="py-2 pr-3">Rang</th><th className="py-2 pr-3">Attributaire</th><th className="py-2 pr-3 text-right">Nombre de marchés</th><th className="py-2 text-right">Montant extrait cumulé (DH)</th></tr></thead>
                  <tbody>{classementAttributaires.map((item,index)=>(
                    <tr key={item.nom} className="border-b last:border-0 hover:bg-slate-50">
                      <td className="py-2 pr-3 font-semibold text-slate-500">{index+1}</td>
                      <td className="py-2 pr-3 font-medium text-slate-800">{item.nom}</td>
                      <td className="py-2 pr-3 text-right tabular-nums">{item.nombreMarches}</td>
                      <td className="py-2 text-right tabular-nums font-semibold">{item.montantCumule.toLocaleString('fr-FR',{maximumFractionDigits:2})}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            ) : <p className="py-4 text-center text-xs text-slate-400">Aucun attributaire renseigné pour cet exercice.</p>}
          </CardContent>
        </Card>

              {/* Upload zone */}
              {showSoumUpload && (
                <Card className="border-0 shadow-md animate-fade-in-up" style={{ borderTop: '4px solid #6366f1' }}>
                  <CardContent className="p-5">
                    <div className="flex items-center gap-3 mb-4">
                      <div className="w-10 h-10 rounded-xl bg-indigo-100 flex items-center justify-center">
                        <FileSpreadsheet className="w-5 h-5 text-indigo-600" />
                      </div>
                      <div>
                        <h4 className="text-sm font-semibold text-slate-700">Mettre à jour les soumissionnaires</h4>
                        <p className="text-[10px] text-slate-400">Uploadez le fichier Excel des résultats des séances d&apos;ouverture</p>
                      </div>
                    </div>
                    <div
                      className="relative border-2 border-dashed rounded-xl p-6 text-center transition-all duration-300 cursor-pointer hover:border-indigo-400 hover:bg-indigo-50/30 border-slate-300 bg-slate-50/50"
                      onClick={() => document.getElementById('soum-file-input2')?.click()}
                    >
                      <input
                        id="soum-file-input2"
                        type="file"
                        accept=".xlsx,.xls"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) handleSoumUpload(file);
                        }}
                      />
                      {soumUploading ? (
                        <div className="space-y-2">
                          <div className="relative w-10 h-10 mx-auto">
                            <div className="absolute inset-0 rounded-full border-4 border-slate-200" />
                            <div className="absolute inset-0 rounded-full border-4 border-indigo-500 border-t-transparent animate-spin" />
                          </div>
                          <p className="text-xs font-medium text-indigo-600">Chargement en cours...</p>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <CloudUpload className="w-8 h-8 mx-auto text-indigo-400" />
                          <p className="text-xs font-medium text-slate-600">
                            Glissez ou <span className="text-indigo-500 underline">cliquez pour parcourir</span>
                          </p>
                          <p className="text-[10px] text-slate-400">Fichier Excel des séances d&apos;ouverture (.xlsx, .xls)</p>
                        </div>
                      )}
                    </div>
                    {soumUploadResult && (
                      <div className={`mt-3 p-3 rounded-xl flex items-center gap-2 text-xs ${soumUploadResult.success ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-red-50 text-red-700 border border-red-200'}`}>
                        {soumUploadResult.success ? <CheckCircle className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
                        <span className="font-medium">{soumUploadResult.message}</span>
                      </div>
                    )}
                  </CardContent>
                </Card>
              )}

              {/* KPI Cards */}
              {soumissionnaireData && Object.keys(soumissionnaireData.projets).length > 0 && (() => {
                // Apply filters to get filtered projets
                const filteredSoumProjets = Object.values(soumissionnaireData.projets).filter(sp => {
                  const ppmMatch = findPPMForSoum(data?.projects, sp.numAO, sp.entite);
                  const matchEntity = filterEntity === 'all' || sp.entite === filterEntity;
                  const matchStatus = filterStatus === 'all' || ppmMatch?.situationAvancement === filterStatus;
                  const matchNature = filterNature === 'all' || ppmMatch?.natureBudget === filterNature;
                  const matchType = filterType === 'all' || ppmMatch?.typeBudget === filterType;
                  const matchProgramme = filterProgramme === 'all' || ppmMatch?.programme === filterProgramme;
                  const matchProjet = filterProjet === 'all' || ppmMatch?.projet === filterProjet;
                  const matchSource = filterSource === 'all' || ppmMatch?.sourceFinancement === filterSource;
                  const matchAttributaire = filterAttributaire === 'all' || ppmMatch?.attributaire === filterAttributaire;
                  return matchEntity && matchStatus && matchNature && matchType && matchProgramme && matchProjet && matchSource && matchAttributaire;
                });
                // Aggregate per-project unique soumissionnaire counts
                const perProject = filteredSoumProjets.map(sp => countUniqueByDecision(sp.soumissionnaires));
                const totalAdmis = perProject.reduce((s, c) => s + c.admis, 0);
                const totalEcartes = perProject.reduce((s, c) => s + c.ecarts, 0);
                const totalEnAttente = perProject.reduce((s, c) => s + c.enAttente, 0);
                const totalReportee = perProject.reduce((s, c) => s + c.reportee, 0);
                const totalAnnule = perProject.reduce((s, c) => s + c.annule, 0);
                const totalUniques = filteredSoumProjets.reduce((s, sp) => s + sp.nbSoumissionnairesUniques, 0);
                const admisRate = totalUniques > 0 ? Math.round(totalAdmis / totalUniques * 100) : 0;
                const ecartesRate = totalUniques > 0 ? Math.round(totalEcartes / totalUniques * 100) : 0;
                const enAttenteRate = totalUniques > 0 ? Math.round(totalEnAttente / totalUniques * 100) : 0;
                const hasSoumFiltersKPI = filterEntity !== 'all' || filterStatus !== 'all' || filterNature !== 'all' || filterType !== 'all' || filterProgramme !== 'all' || filterProjet !== 'all' || filterSource !== 'all' || filterAttributaire !== 'all';

                return (
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <Card className="border-0 shadow-md" style={{ borderTop: '4px solid #6366f1' }}>
                      <CardContent className="p-4 text-center">
                        <Users className="w-6 h-6 text-indigo-500 mx-auto mb-1" />
                        <p className="text-2xl font-bold text-indigo-700">{totalUniques}</p>
                        <p className="text-[10px] text-slate-500 uppercase tracking-wider">Soumissionnaires{hasSoumFiltersKPI ? ' (filtrés)' : ''}</p>
                      </CardContent>
                    </Card>
                    <Card className="border-0 shadow-md" style={{ borderTop: '4px solid #16a34a' }}>
                      <CardContent className="p-4 text-center">
                        <UserCheck className="w-6 h-6 text-green-500 mx-auto mb-1" />
                        <p className="text-2xl font-bold text-green-700">{totalAdmis}</p>
                        <p className="text-[10px] text-slate-500 uppercase tracking-wider">Admis ({admisRate}%)</p>
                      </CardContent>
                    </Card>
                    <Card className="border-0 shadow-md" style={{ borderTop: '4px solid #dc2626' }}>
                      <CardContent className="p-4 text-center">
                        <UserX className="w-6 h-6 text-red-500 mx-auto mb-1" />
                        <p className="text-2xl font-bold text-red-700">{totalEcartes}</p>
                        <p className="text-[10px] text-slate-500 uppercase tracking-wider">Ecartés ({ecartesRate}%)</p>
                      </CardContent>
                    </Card>
                    <Card className="border-0 shadow-md" style={{ borderTop: '4px solid #d97706' }}>
                      <CardContent className="p-4 text-center">
                        <Clock className="w-6 h-6 text-amber-500 mx-auto mb-1" />
                        <p className="text-2xl font-bold text-amber-700">{totalEnAttente > 0 ? totalEnAttente : '—'}</p>
                        <p className="text-[10px] text-slate-500 uppercase tracking-wider">En attente{totalEnAttente > 0 ? ` (${enAttenteRate}%)` : ''}</p>
                      </CardContent>
                    </Card>
                  </div>
                );
              })()}

              {/* Soumissionnaire Filters */}
              {soumissionnaireData && Object.keys(soumissionnaireData.projets).length > 0 && (
                <div className="max-w-[1800px] mx-auto px-0 pb-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Select value={filterEntity} onValueChange={setFilterEntity}>
                      <SelectTrigger className="h-7 text-[10px] w-[130px] bg-white border-slate-200"><SelectValue placeholder="Entité" /></SelectTrigger>
                      <SelectContent>{entities.map(e => <SelectItem key={e} value={e} className="text-[10px]"><span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full" style={{backgroundColor: entityColorMap[e]}} />{e}</span></SelectItem>)}<SelectItem value="all" className="text-[10px]">Toutes les entités</SelectItem></SelectContent>
                    </Select>
                    <Select value={filterStatus} onValueChange={setFilterStatus}>
                      <SelectTrigger className="h-7 text-[10px] w-[140px] bg-white border-slate-200"><SelectValue placeholder="Statut" /></SelectTrigger>
                      <SelectContent>{statuses.map(s => <SelectItem key={s} value={s} className="text-[10px]"><span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full" style={{backgroundColor: statusColor[s]}} />{s}</span></SelectItem>)}<SelectItem value="all" className="text-[10px]">Tous les statuts</SelectItem></SelectContent>
                    </Select>
                    <Select value={filterNature} onValueChange={setFilterNature}>
                      <SelectTrigger className="h-7 text-[10px] w-[120px] bg-white border-slate-200"><SelectValue placeholder="Nature" /></SelectTrigger>
                      <SelectContent>{natures.map(n => <SelectItem key={n} value={n} className="text-[10px]">{n}</SelectItem>)}<SelectItem value="all" className="text-[10px]">Toutes natures</SelectItem></SelectContent>
                    </Select>
                    <Select value={filterType} onValueChange={setFilterType}>
                      <SelectTrigger className="h-7 text-[10px] w-[120px] bg-white border-slate-200"><SelectValue placeholder="Type" /></SelectTrigger>
                      <SelectContent>{types.map(t => <SelectItem key={t} value={t} className="text-[10px]">{t}</SelectItem>)}<SelectItem value="all" className="text-[10px]">Tous types</SelectItem></SelectContent>
                    </Select>
                    <Select value={filterProgramme} onValueChange={setFilterProgramme}>
                      <SelectTrigger className="h-7 text-[10px] w-[120px] bg-white border-slate-200"><SelectValue placeholder="Programme" /></SelectTrigger>
                      <SelectContent>{programmes.map(p => <SelectItem key={p} value={p} className="text-[10px]">{p}</SelectItem>)}<SelectItem value="all" className="text-[10px]">Tous programmes</SelectItem></SelectContent>
                    </Select>
                    <Select value={filterProjet} onValueChange={setFilterProjet}>
                      <SelectTrigger className="h-7 text-[10px] w-[140px] bg-white border-slate-200"><SelectValue placeholder="Projet" /></SelectTrigger>
                      <SelectContent>{projets.map(p => <SelectItem key={p} value={p} className="text-[10px]">{p}</SelectItem>)}<SelectItem value="all" className="text-[10px]">Tous AO</SelectItem></SelectContent>
                    </Select>
                    <Select value={filterSource} onValueChange={setFilterSource}>
                      <SelectTrigger className="h-7 text-[10px] w-[140px] bg-white border-slate-200"><SelectValue placeholder="Source financement" /></SelectTrigger>
                      <SelectContent>{sources.map(s => <SelectItem key={s} value={s} className="text-[10px]">{s}</SelectItem>)}<SelectItem value="all" className="text-[10px]">Toutes sources</SelectItem></SelectContent>
                    </Select>
                    <Select value={filterAttributaire} onValueChange={setFilterAttributaire}>
                      <SelectTrigger className="h-7 text-[10px] w-[160px] bg-white border-slate-200"><SelectValue placeholder="Attributaire" /></SelectTrigger>
                      <SelectContent>{attributaires.map(a => <SelectItem key={a} value={a} className="text-[10px]">{a}</SelectItem>)}<SelectItem value="all" className="text-[10px]">Tous attributaires</SelectItem></SelectContent>
                    </Select>
                    {hasActiveFilters && (
                      <Button variant="ghost" size="sm" onClick={clearAllFilters} className="h-7 text-[10px] text-red-500 hover:text-red-700 hover:bg-red-50 gap-1">
                        <X className="w-3 h-3" />Réinitialiser
                      </Button>
                    )}
                  </div>
                </div>
              )}

              {/* Main Table */}
              {soumissionnaireData && Object.keys(soumissionnaireData.projets).length > 0 ? (
                <Card className="border-0 shadow-md overflow-hidden" style={{ borderTop: '4px solid #6366f1' }}>
                  <CardContent className="p-0">
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[1720px] table-fixed text-xs">
                        <colgroup>
                          <col style={{ width: '120px' }} />
                          <col style={{ width: '90px' }} />
                          <col style={{ width: '380px' }} />
                          <col style={{ width: '220px' }} />
                          <col style={{ width: '100px' }} />
                          <col style={{ width: '90px' }} />
                          <col style={{ width: '100px' }} />
                          <col style={{ width: '120px' }} />
                          <col style={{ width: '140px' }} />
                          <col style={{ width: '210px' }} />
                          <col style={{ width: '130px' }} />
                          <col style={{ width: '110px' }} />
                          <col style={{ width: '90px' }} />
                        </colgroup>
                        <thead>
                          <tr className="bg-gradient-to-r from-indigo-50 to-violet-50 border-b border-indigo-100 text-[10px] text-indigo-700 uppercase tracking-wider">
                            <th className="px-4 py-3 text-left">N° AO</th>
                            <th className="px-4 py-3 text-left">Entité</th>
                            <th className="px-4 py-3 text-left">Objet</th>
                            <th className="px-4 py-3 text-left">Séance</th>
                            <th className="px-4 py-3 text-center">Nb Soum.</th>
                            <th className="px-4 py-3 text-center">Admis</th>
                            <th className="px-4 py-3 text-center">Ecartés</th>
                            <th className="px-4 py-3 text-center">Taux</th>
                            <th className="px-4 py-3 text-left">Date Jugement</th>
                            <th className="px-4 py-3 text-left">Attributaire</th>
                            <th className="px-4 py-3 text-right">Montant extrait</th>
                            <th className="px-4 py-3 text-left">N° Marché</th>
                            <th className="px-4 py-3 text-center">Statut</th>
                            <th className="px-4 py-3 text-center">Détail</th>
                          </tr>
                        </thead>
                        <tbody>
                          {Object.entries(soumissionnaireData.projets)
                            .filter(([, sp]) => {
                              const ppmMatch = findPPMForSoum(data?.projects, sp.numAO, sp.entite);
                              const matchEntity = filterEntity === 'all' || sp.entite === filterEntity;
                              const matchStatus = filterStatus === 'all' || ppmMatch?.situationAvancement === filterStatus;
                              const matchNature = filterNature === 'all' || ppmMatch?.natureBudget === filterNature;
                              const matchType = filterType === 'all' || ppmMatch?.typeBudget === filterType;
                              const matchProgramme = filterProgramme === 'all' || ppmMatch?.programme === filterProgramme;
                              const matchProjet = filterProjet === 'all' || ppmMatch?.projet === filterProjet;
                              const matchSource = filterSource === 'all' || ppmMatch?.sourceFinancement === filterSource;
                              const matchAttributaire = filterAttributaire === 'all' || ppmMatch?.attributaire === filterAttributaire;
                              return matchEntity && matchStatus && matchNature && matchType && matchProgramme && matchProjet && matchSource && matchAttributaire;
                            })
                            .sort(([,a],[,b]) => {
                              const parseSeanceDate = (sp: typeof a) => {
                                const seances = sp.soumissionnaires.map(s => s.seance).filter(Boolean);
                                if (seances.length === 0) return new Date('9999-12-31');
                                const dates = seances.map(s => {
                                  const m = s.match(/(\d{1,2})\s+(\w+)\s+(\d{4})/);
                                  if (m) { try { return new Date(`${m[2]} ${m[1]}, ${m[3]}`); } catch { return new Date('9999-12-31'); } }
                                  return new Date('9999-12-31');
                                });
                                return dates.reduce((min, d) => d < min ? d : min, dates[0]);
                              };
                              const dateA = parseSeanceDate(a);
                              const dateB = parseSeanceDate(b);
                              return dateA.getTime() - dateB.getTime();
                            })
                            .map(([key, sp]) => {
                            const { admis, ecarts, enAttente: enAtt, reportee: rep, annule: ann } = countUniqueByDecision(sp.soumissionnaires);
                            const taux = sp.nbSoumissionnairesUniques > 0 ? Math.round(admis / sp.nbSoumissionnairesUniques * 100) : 0;
                            // Séances uniques
                            const seances = [...new Set(sp.soumissionnaires.map(s => s.seance))].filter(Boolean);
                            // Find matching PPM project for dateJugement & attributaire
                            const ppmMatch = findPPMForSoum(data?.projects, sp.numAO, sp.entite);
                            return (
                              <tr key={key} className="border-b border-slate-50 hover:bg-indigo-50/30 transition-colors">
                                <td className="px-4 py-3">
                                  <Badge
                                    className="bg-indigo-100 text-indigo-700 border-0 text-[10px] font-mono cursor-help"
                                    title={exAOTitle(ppmMatch?.numAO || sp.numAOComplet)}
                                  >
                                    {ppmMatch?.numAO ? `${ppmMatch.numAO}/${sp.numAOComplet.split('/').slice(1).join('/')}` : sp.numAOComplet}
                                    {(ppmMatch?.numAO && String(ppmMatch.numAO).includes('ex') || sp.numAOComplet.includes('ex')) && <span className="ml-1 text-[8px] opacity-60">↻</span>}
                                  </Badge>
                                </td>
                                <td className="px-4 py-3">
                                  <div className="flex items-center gap-1.5">
                                    <Building2 className="w-3.5 h-3.5 text-slate-400" />
                                    <span className="font-semibold text-slate-700">{sp.entite}</span>
                                  </div>
                                </td>
                                <td className="px-4 py-3 text-slate-600 align-top whitespace-normal" style={{ lineHeight: '1.6', wordBreak: 'normal', overflowWrap: 'break-word', hyphens: 'none' }}>{ppmMatch?.objet?.trim() || sp.objetAO?.trim() || '—'}</td>
                                <td className="px-4 py-3">
                                  <div className="space-y-0.5">
                                    {seances.slice(0, 3).map((seance, i) => (
                                      <div key={i} className="flex items-center gap-1 text-[10px]">
                                        <CalendarDays className="w-3 h-3 text-indigo-400" />
                                        <span className="text-slate-600 whitespace-nowrap leading-4" style={{ wordBreak: 'normal', overflowWrap: 'normal' }}>{formatSeanceLabel(seance)}</span>
                                      </div>
                                    ))}
                                    {seances.length > 3 && (
                                      <span className="text-[9px] text-indigo-400">+{seances.length - 3} autres</span>
                                    )}
                                  </div>
                                </td>
                                <td className="px-4 py-3 text-center">
                                  <span className="inline-flex items-center gap-1 font-bold text-indigo-700">
                                    <Users className="w-3 h-3" />
                                    {sp.nbSoumissionnairesUniques}
                                  </span>
                                </td>
                                <td className="px-4 py-3 text-center">
                                  {admis > 0 ? (
                                    <Badge className="bg-green-100 text-green-700 border-0 text-[10px]">
                                      <UserCheck className="w-3 h-3 mr-0.5" />{admis}
                                    </Badge>
                                  ) : (
                                    <span className="text-slate-300">—</span>
                                  )}
                                </td>
                                <td className="px-4 py-3 text-center">
                                  {ecarts > 0 ? (
                                    <Badge className="bg-red-100 text-red-700 border-0 text-[10px]">
                                      <UserX className="w-3 h-3 mr-0.5" />{ecarts}
                                    </Badge>
                                  ) : (
                                    <span className="text-slate-300">—</span>
                                  )}
                                </td>
                                <td className="px-4 py-3 text-center">
                                  <div className="flex items-center justify-center gap-2">
                                    <div className="w-14 h-2 bg-slate-100 rounded-full overflow-hidden">
                                      <div
                                        className={`h-full rounded-full transition-all duration-500 ${taux >= 70 ? 'bg-green-500' : taux >= 40 ? 'bg-amber-500' : 'bg-red-500'}`}
                                        style={{ width: `${taux}%` }}
                                      />
                                    </div>
                                    <span className={`text-[10px] font-bold ${taux >= 70 ? 'text-green-700' : taux >= 40 ? 'text-amber-700' : 'text-red-700'}`}>{taux}%</span>
                                  </div>
                                </td>
                                <td className="px-4 py-3">
                                  {ppmMatch?.dateJugement ? (
                                    <div className="flex items-center gap-1.5">
                                      <CalendarDays className="w-3.5 h-3.5 text-blue-400" />
                                      <span className="text-slate-700 font-medium">{new Date(ppmMatch.dateJugement).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' })}</span>
                                    </div>
                                  ) : (
                                    <span className="text-slate-300">—</span>
                                  )}
                                </td>
                                <td className="px-4 py-3">
                                  {ppmMatch?.attributaire ? (
                                    <div className="flex items-center gap-1.5">
                                      <CheckCircle2 className="w-3.5 h-3.5 text-green-500" />
                                      <span className="font-semibold text-green-700 whitespace-normal break-words leading-4" style={{ overflowWrap: 'anywhere' }}>{ppmMatch.attributaire}</span>
                                    </div>
                                  ) : (
                                    <span className="text-slate-300">—</span>
                                  )}
                                </td>
                                <td className="px-4 py-3 text-right font-semibold text-amber-700 whitespace-nowrap">{ppmMatch?.montantExtrait ? fmtM(ppmMatch.montantExtrait) : '—'}</td>
                                <td className="px-4 py-3">
                                  {ppmMatch?.numMarche ? (
                                    <Badge className="bg-cyan-100 text-cyan-700 border-0 text-[10px] font-mono">{ppmMatch.numMarche}</Badge>
                                  ) : (
                                    <span className="text-slate-300">—</span>
                                  )}
                                </td>
                                <td className="px-4 py-3 text-center">
                                  {ppmMatch?.situationAvancement ? (
                                    <Badge
                                      className="border-0 text-[10px]"
                                      style={{
                                        backgroundColor: (statusColor[ppmMatch.situationAvancement] || '#6b7280') + '18',
                                        color: statusColor[ppmMatch.situationAvancement] || '#6b7280',
                                      }}
                                    >
                                      {statusIcon[ppmMatch.situationAvancement]}
                                      <span className="ml-1">{ppmMatch.situationAvancement}</span>
                                    </Badge>
                                  ) : (
                                    <span className="text-slate-300">—</span>
                                  )}
                                </td>
                                <td className="px-4 py-3 text-center">
                                  <button
                                    className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-indigo-100 hover:bg-indigo-200 text-indigo-600 hover:text-indigo-800 transition-all duration-200 hover:shadow-md hover:scale-110 active:scale-95"
                                    title="Voir le détail complet"
                                    onClick={() => { setSelectedSoumProjet(sp); setShowSoumModal(true); }}
                                  >
                                    <ArrowUpRight className="w-4 h-4" />
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </CardContent>
                </Card>
              ) : (
                <Card className="border-0 shadow-md">
                  <CardContent className="p-12 text-center">
                    <FileSpreadsheet className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                    <h3 className="text-sm font-semibold text-slate-500 mb-1">Aucune donnée de soumissionnaires</h3>
                    <p className="text-xs text-slate-400">Uploadez le fichier Excel des résultats des séances d&apos;ouverture pour voir les données.</p>
                  </CardContent>
                </Card>
              )}

              {/* Source info */}
              {soumissionnaireData && (
                <div className="text-center text-[10px] text-slate-400 py-2">
                  Source : {soumissionnaireData.fileName || 'soumissionnaires.xlsx'} — Mis à jour : {soumissionnaireData.lastUpdated ? new Date(soumissionnaireData.lastUpdated).toLocaleString('fr-FR') : '—'}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── GED centralisée ── */}
        {sidebarTab === 'ged' && (
          <div className="min-h-screen bg-slate-50 text-slate-800 animate-fade-in-up">
            <div className="px-6 py-6">
              <GedManagement year={selectedYear} projects={data?.projects || []} isAdmin={isAdmin} initialAoId={gedAoId} />
            </div>
          </div>
        )}

        {/* ── Full-Screen View 5: Fiches AO ── */}
        {sidebarTab === 'fiches' && (() => {
          /* ── Helpers for Fiches ── */
          const isValidDate = (d: string | null) => d && d !== 'null' && !isNaN(new Date(d).getTime());
          const fmtDate = (d: string | null) => isValidDate(d) ? new Date(d!).toLocaleDateString('fr-FR') : '—';
          const fmtNum = (v: number | null | undefined) => v != null ? v.toLocaleString('fr-FR') : '—';
          const fmtPct = (v: number | null | undefined) => v != null && v > 0 ? `${v.toFixed(1)}%` : '—';
          const fmtMDH = (v: number | null | undefined) => v != null ? `${(v / 1_000_000).toFixed(2)} MDH` : '—';

          /* Get soumissionnaire info for a project */
          const getSoumissionnaires = (p: PPMProject) => {
            if (!soumissionnaireData?.projets) return { nb: 0, noms: [] as string[] };
            const numAO = String(p.numAO ?? p.id);
            const entite = p.entite;
            // Try multiple key formats
            const candidates = [
              `${numAO}/${entite}`,
              `${p.id}/${entite}`,
            ];
            for (const key of candidates) {
              const found = soumissionnaireData.projets[key];
              if (found) {
                const uniqueNoms = [...new Set(found.soumissionnaires.filter(s => s.nom).map(s => s.nom!))];
                return { nb: found.nbSoumissionnairesUniques || uniqueNoms.length, noms: uniqueNoms };
              }
            }
            return { nb: 0, noms: [] as string[] };
          };

          /* Compute days between two dates */
          const daysBetween = (a: string | null, b: string | null) => {
            if (!isValidDate(a) || !isValidDate(b)) return null;
            return Math.round((new Date(b!).getTime() - new Date(a!).getTime()) / 86400000);
          };

          /* Status color and icon */
          const getStatusStyle = (s: string) => {
            const map: Record<string, { bg: string; text: string; icon: React.ReactNode }> = {
              'Publié sur PMP': { bg: 'bg-blue-50', text: 'text-blue-700', icon: <Megaphone className="w-3.5 h-3.5" /> },
              'A programmer': { bg: 'bg-gray-50', text: 'text-gray-600', icon: <Clock className="w-3.5 h-3.5" /> },
              'Ouvert': { bg: 'bg-sky-50', text: 'text-sky-700', icon: <FileSpreadsheet className="w-3.5 h-3.5" /> },
              'Jugé': { bg: 'bg-amber-50', text: 'text-amber-700', icon: <Gavel className="w-3.5 h-3.5" /> },
              'Infructueux': { bg: 'bg-red-50', text: 'text-red-700', icon: <XCircle className="w-3.5 h-3.5" /> },
              'Annulé': { bg: 'bg-red-100', text: 'text-red-800', icon: <Ban className="w-3.5 h-3.5" /> },
              'Engagé': { bg: 'bg-green-50', text: 'text-green-700', icon: <CheckCircle className="w-3.5 h-3.5" /> },
              'DAO Envoyé au CE': { bg: 'bg-purple-50', text: 'text-purple-700', icon: <Scale className="w-3.5 h-3.5" /> },
            };
            return map[s] || { bg: 'bg-gray-50', text: 'text-gray-600', icon: <AlertCircle className="w-3.5 h-3.5" /> };
          };

          /* Taux calculés */
          const tauxEngagement = (p: PPMProject) => {
            if (p.estimationAdmin && p.estimationAdmin > 0 && p.montantEngagement && p.montantEngagement > 0) {
              return Math.round(p.montantEngagement / p.estimationAdmin * 100 * 10) / 10;
            }
            return null;
          };
          const tauxExtraction = (p: PPMProject) => {
            if (p.estimationAdmin && p.estimationAdmin > 0 && p.montantExtrait && p.montantExtrait > 0) {
              return Math.round(p.montantExtrait / p.estimationAdmin * 100 * 10) / 10;
            }
            return null;
          };
          const tauxEngagementBudget = (p: PPMProject) => {
            const budget = p.cp + p.ce;
            if (budget > 0 && p.montantEngagement && p.montantEngagement > 0) {
              return Math.round(p.montantEngagement / budget * 100 * 10) / 10;
            }
            return null;
          };
          const tauxEngagementCP = (p: PPMProject) => {
            if (p.cp > 0 && p.engagementCP && p.engagementCP > 0) {
              return Math.round(p.engagementCP / p.cp * 100 * 10) / 10;
            }
            return null;
          };
          const tauxEngagementCE = (p: PPMProject) => {
            if (p.ce > 0 && p.engagementCE && p.engagementCE > 0) {
              return Math.round(p.engagementCE / p.ce * 100 * 10) / 10;
            }
            return null;
          };

          /* Print functions */
          const printAllFiches = () => {
            setFichePrintMode(true);
            setTimeout(() => { window.print(); setFichePrintMode(false); }, 300);
          };
          const printSingleFiche = (id: number) => {
            setExpandedFiche(id);
            setFichePrintMode(true);
            setTimeout(() => { window.print(); setFichePrintMode(false); }, 300);
          };

          const fichesFiltered = filtered.filter(p => {
            const matchSearch = !ficheSearch || 
              String(p.numAO ?? '').toLowerCase().includes(ficheSearch.toLowerCase()) ||
              p.objet.toLowerCase().includes(ficheSearch.toLowerCase()) ||
              p.entite.toLowerCase().includes(ficheSearch.toLowerCase()) ||
              (p.attributaire ?? '').toLowerCase().includes(ficheSearch.toLowerCase());
            const matchStatus = ficheStatusFilter === 'all' || p.situationAvancement === ficheStatusFilter;
            const matchEntity = ficheEntityFilter === 'all' || p.entite === ficheEntityFilter;
            const matchAttributaire = filterAttributaire === 'all' || p.attributaire === filterAttributaire;
            return matchSearch && matchStatus && matchEntity && matchAttributaire;
          });

          const uniqueStatuses = [...new Set(filtered.map(p => p.situationAvancement))].sort();
          const uniqueEntities = [...new Set(filtered.map(p => p.entite))].sort();
          const uniqueAttributairesFiches = [...new Set(projects.map(p => p.attributaire).filter(Boolean))].sort();

          return (
          <div className="flex-1 overflow-auto bg-gradient-to-br from-slate-50 via-blue-50/30 to-violet-50/20">
            {/* ── Print-specific CSS for Fiches ── */}
            <style>{`
              @media print {
                body * { visibility: visible !important; }
                aside, .no-print { display: none !important; }
                main { margin-left: 0 !important; }
                .fiche-card { page-break-inside: avoid; break-inside: avoid; margin-bottom: 8px; border: 1px solid #ccc !important; box-shadow: none !important; border-radius: 8px !important; }
                .fiche-card + .fiche-card { page-break-before: auto; }
                .fiche-header { background: #f8fafc !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
                .fiche-timeline { background: #f1f5f9 !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
                .fiche-badge { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
                .fiche-bar { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
                /* Force gray text to black for printing */
                .text-slate-300, .text-slate-400, .text-slate-500, .text-gray-300, .text-gray-400, .text-gray-500 { color: #000000 !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
                @page { margin: 1cm; size: A4; }
              }
            `}</style>

            {/* Header */}
            <div className="no-print sticky top-0 z-30 bg-white/80 backdrop-blur-xl border-b border-slate-200/60 px-6 py-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center shadow-lg shadow-indigo-500/25">
                    <FileSearch className="w-5 h-5 text-white" />
                  </div>
                  <div>
                    <h2 className="text-lg font-bold text-slate-800">Fiches Appels d&apos;Offres</h2>
                    <p className="text-xs text-slate-500">{fichesFiltered.length} AO • Fiche synthétique du lancement à l&apos;engagement</p>
                  </div>
                </div>
                {/* Search & Filters */}
                <div className="flex items-center gap-3">
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Rechercher AO, objet, attributaire..."
                      value={ficheSearch}
                      onChange={e => setFicheSearch(e.target.value)}
                      className="pl-9 pr-4 py-2 text-sm border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-300 focus:border-indigo-400 bg-white w-64"
                    />
                  </div>
                  <select value={ficheStatusFilter} onChange={e => setFicheStatusFilter(e.target.value)}
                    className="text-sm border border-slate-200 rounded-lg px-3 py-2 bg-white focus:ring-2 focus:ring-indigo-300">
                    <option value="all">Tous statuts</option>
                    {uniqueStatuses.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                  <select value={filterAttributaire} onChange={e => setFilterAttributaire(e.target.value)}
                    className="text-sm border border-slate-200 rounded-lg px-3 py-2 bg-white focus:ring-2 focus:ring-indigo-300">
                    <option value="all">Tous attributaires</option>
                    {uniqueAttributairesFiches.map(a => <option key={a} value={a}>{a}</option>)}
                  </select>
                  <select value={ficheEntityFilter} onChange={e => setFicheEntityFilter(e.target.value)}
                    className="text-sm border border-slate-200 rounded-lg px-3 py-2 bg-white focus:ring-2 focus:ring-indigo-300">
                    <option value="all">Toutes entités</option>
                    {uniqueEntities.map(e => <option key={e} value={e}>{e}</option>)}
                  </select>
                  <Button variant="outline" size="sm" onClick={() => { setFicheSearch(''); setFicheStatusFilter('all'); setFicheEntityFilter('all'); }}
                    className="text-xs h-8 rounded-lg">
                    <X className="w-3 h-3 mr-1" />Réinitialiser
                  </Button>
                  <Button onClick={printAllFiches} size="sm" className="text-xs h-8 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5">
                    <Printer className="w-3.5 h-3.5" />Imprimer les fiches
                  </Button>
                </div>
              </div>
            </div>

            {/* Fiches Grid */}
            <div className="p-6 space-y-4">
              {fichesFiltered.length === 0 && (
                <div className="text-center py-20 text-slate-400">
                  <FileSearch className="w-12 h-12 mx-auto mb-3 opacity-30" />
                  <p className="text-sm">Aucune fiche AO trouvée</p>
                </div>
              )}
              {fichesFiltered.map(p => {
                const soum = getSoumissionnaires(p);
                const st = getStatusStyle(p.situationAvancement);
                const tEng = tauxEngagement(p);
                const tExt = tauxExtraction(p);
                const tEngBudg = tauxEngagementBudget(p);
                const tEngCP = tauxEngagementCP(p);
                const tEngCE = tauxEngagementCE(p);
                const dOuvJug = daysBetween(p.dateOuverture, p.dateJugement);
                const dJugEng = daysBetween(p.dateJugement, p.dateEngagement);
                const dOuvEng = daysBetween(p.dateOuverture, p.dateEngagement);
                const isExpanded = expandedFiche === p.id || fichePrintMode;

                return (
                <div key={p.id} className="fiche-card bg-white rounded-2xl border border-slate-200/80 shadow-sm hover:shadow-md transition-all duration-200 overflow-hidden">
                  {/* Card Header */}
                  <div className="fiche-header px-5 py-4 flex items-center justify-between cursor-pointer" onClick={() => !fichePrintMode && setExpandedFiche(isExpanded && !fichePrintMode ? null : p.id)}>
                    <div className="flex items-center gap-4 flex-1 min-w-0">
                      {/* AO Number Badge */}
                      <div className="flex-shrink-0 w-14 h-14 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center shadow-md shadow-indigo-500/20">
                        <span className="text-white font-bold text-lg">{p.id}</span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="text-xs font-mono text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-md">
                            {p.numAO ? `AO N° ${p.numAO}` : `AO N° ${p.id}`}
                          </span>
                          <span className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-md font-medium ${st.bg} ${st.text}`}>
                            {st.icon} {p.situationAvancement}
                          </span>
                          <span className="text-xs text-slate-400 bg-slate-50 px-2 py-0.5 rounded-md">{p.entite}</span>
                        </div>
                        <p className="text-sm font-semibold text-slate-800">{p.objet}</p>
                        {p.situationAvancement === 'Engagé' && (
                          <div className="mt-1 flex items-center gap-1.5 text-xs">
                            <span className="font-semibold text-slate-500">Attributaire :</span>
                            <span className="font-semibold text-emerald-700">{p.attributaire || 'Non renseigné'}</span>
                          </div>
                        )}
                        <div className="flex items-center gap-3 mt-1 text-xs text-slate-500">
                          {p.programme && <span className="flex items-center gap-1"><Tag className="w-3 h-3" />{p.programme}</span>}
                          {p.projet && <span className="flex items-center gap-1"><MapPin className="w-3 h-3" />{p.projet}</span>}
                          <span className="flex items-center gap-1"><Banknote className="w-3 h-3" />{fmtMDH(p.cp + p.ce)}</span>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      {/* Quick KPIs */}
                      <div className="hidden md:flex items-center gap-4 mr-4">
                        <div className="text-center">
                          <div className="text-[10px] text-slate-400 uppercase tracking-wider">Estimation</div>
                          <div className="text-sm font-bold text-slate-700">{fmtMDH(p.estimationAdmin)}</div>
                        </div>
                        <div className="text-center">
                          <div className="text-[10px] text-slate-400 uppercase tracking-wider">Engagement</div>
                          <div className="text-sm font-bold text-green-600">{fmtMDH(p.montantEngagement)}</div>
                        </div>
                        <div className="text-center">
                          <div className="text-[10px] text-slate-400 uppercase tracking-wider">Taux Eng.</div>
                          <div className={`text-sm font-bold ${tEng != null ? (tEng > 100 ? 'text-red-600' : 'text-green-600') : 'text-slate-400'}`}>
                            {fmtPct(tEng)}
                          </div>
                        </div>
                      </div>
                      <button onClick={(e) => { e.stopPropagation(); printSingleFiche(p.id); }} className="no-print w-7 h-7 rounded-lg bg-slate-100 hover:bg-indigo-100 flex items-center justify-center transition-colors" title="Imprimer cette fiche">
                        <Printer className="w-3.5 h-3.5 text-slate-500 hover:text-indigo-600" />
                      </button>
                      <button onClick={(e) => { e.stopPropagation(); setGedAoId(String(p.id)); setSidebarTab('ged'); }} className="no-print h-7 px-2 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 flex items-center gap-1.5 text-[10px] font-semibold transition-colors" title="Ouvrir les documents GED de cet AO">
                        <FolderOpen className="w-3.5 h-3.5" /> GED
                      </button>
                      {!fichePrintMode && (isExpanded ? <ChevronUp className="w-5 h-5 text-slate-400" /> : <ChevronDown className="w-5 h-5 text-slate-400" />)}
                    </div>
                  </div>

                  {/* Expanded Detail */}
                  {isExpanded && (
                  <div className="border-t border-slate-100">
                    {/* Timeline visuelle */}
                    <div className="fiche-timeline px-5 py-4 bg-gradient-to-r from-slate-50 to-indigo-50/30">
                      <div className="flex items-center justify-between relative">
                        <div className="absolute top-4 left-0 right-0 h-0.5 bg-slate-200" />
                        {/* Étape 1: Ouverture */}
                        <div className="relative flex flex-col items-center z-10">
                          <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold ${isValidDate(p.dateOuverture) ? 'bg-blue-500 text-white shadow-md shadow-blue-500/30' : 'bg-slate-200 text-slate-400'}`}>
                            1
                          </div>
                          <div className="mt-2 text-center">
                            <div className="text-[10px] font-semibold text-slate-600 uppercase">Ouverture</div>
                            <div className="text-xs text-slate-800 font-medium">{fmtDate(p.dateOuverture)}</div>
                            {dOuvJug != null && <div className="text-[10px] text-indigo-500 font-medium">{dOuvJug}j → Jugé</div>}
                          </div>
                        </div>
                        {/* Étape 2: Jugement */}
                        <div className="relative flex flex-col items-center z-10">
                          <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold ${isValidDate(p.dateJugement) ? 'bg-amber-500 text-white shadow-md shadow-amber-500/30' : 'bg-slate-200 text-slate-400'}`}>
                            2
                          </div>
                          <div className="mt-2 text-center">
                            <div className="text-[10px] font-semibold text-slate-600 uppercase">Jugement</div>
                            <div className="text-xs text-slate-800 font-medium">{fmtDate(p.dateJugement)}</div>
                            {dJugEng != null && <div className="text-[10px] text-indigo-500 font-medium">{dJugEng}j → Engagé</div>}
                          </div>
                        </div>
                        {/* Étape 3: Engagement */}
                        <div className="relative flex flex-col items-center z-10">
                          <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold ${isValidDate(p.dateEngagement) ? 'bg-green-500 text-white shadow-md shadow-green-500/30' : 'bg-slate-200 text-slate-400'}`}>
                            3
                          </div>
                          <div className="mt-2 text-center">
                            <div className="text-[10px] font-semibold text-slate-600 uppercase">Engagement</div>
                            <div className="text-xs text-slate-800 font-medium">{fmtDate(p.dateEngagement)}</div>
                            {dOuvEng != null && <div className="text-[10px] text-indigo-500 font-medium">Total: {dOuvEng}j</div>}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Détails en grille */}
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-0">
                      {/* Col 1: Informations Générales */}
                      <div className="p-5 border-r border-b border-slate-100">
                        <h4 className="text-xs font-bold text-indigo-600 uppercase tracking-wider mb-3 flex items-center gap-1.5">
                          <FileSpreadsheet className="w-3.5 h-3.5" /> Informations Générales
                        </h4>
                        <div className="space-y-2.5">
                          <div className="flex justify-between">
                            <span className="text-xs text-slate-500">N° AO</span>
                            <span className="text-xs font-semibold text-slate-800">{p.numAO ?? p.id}</span>
                          </div>
                          {p.situationAvancement === 'Engagé' && (
                            <div className="flex justify-between gap-3">
                              <span className="text-xs text-slate-500">Attributaire</span>
                              <span className="text-xs font-semibold text-emerald-700 text-right">{p.attributaire || 'Non renseigné'}</span>
                            </div>
                          )}
                          <div className="flex justify-between">
                            <span className="text-xs text-slate-500">Type Budget</span>
                            <span className="text-xs font-medium text-slate-700">{p.typeBudget || '—'}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-xs text-slate-500">Nature Budget</span>
                            <span className="text-xs font-medium text-slate-700">{p.natureBudget || '—'}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-xs text-slate-500">Source Financement</span>
                            <span className="text-xs font-medium text-slate-700">{p.sourceFinancement || '—'}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-xs text-slate-500">Programme</span>
                            <span className="text-xs font-medium text-slate-700">{p.programme || '—'}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-xs text-slate-500">Projet</span>
                            <span className="text-xs font-medium text-slate-700">{p.projet || '—'}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-xs text-slate-500">Entité</span>
                            <span className="text-xs font-semibold text-indigo-700">{p.entite}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-xs text-slate-500">Délais d&apos;exécution</span>
                            <span className="text-xs font-medium text-slate-700">{p.delaisExecution || '—'}</span>
                          </div>
                        </div>
                      </div>

                      {/* Col 2: Budget & Estimation */}
                      <div className="p-5 border-r border-b border-slate-100">
                        <h4 className="text-xs font-bold text-green-600 uppercase tracking-wider mb-3 flex items-center gap-1.5">
                          <DollarSign className="w-3.5 h-3.5" /> Budget & Montants
                        </h4>
                        <div className="space-y-2.5">
                          <div className="flex justify-between">
                            <span className="text-xs text-slate-500">CP (Crédits de Paiement)</span>
                            <span className="text-xs font-semibold text-slate-800">{fmtMDH(p.cp)}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-xs text-slate-500">CE (Crédits d&apos;Engagement)</span>
                            <span className="text-xs font-semibold text-slate-800">{fmtMDH(p.ce)}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-xs text-slate-500">Budget Total</span>
                            <span className="text-xs font-bold text-slate-900">{fmtMDH(p.cp + p.ce)}</span>
                          </div>
                          <div className="h-px bg-slate-100 my-1" />
                          <div className="flex justify-between">
                            <span className="text-xs text-slate-500">Estimation Administrative</span>
                            <span className="text-xs font-semibold text-blue-700">{fmtMDH(p.estimationAdmin)}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-xs text-slate-500">Montant Extrait</span>
                            <span className="text-xs font-semibold text-amber-700">{fmtMDH(p.montantExtrait)}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-xs text-slate-500">Montant Engagement</span>
                            <span className="text-xs font-bold text-green-700">{fmtMDH(p.montantEngagement)}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-xs text-slate-500">Engagement CP</span>
                            <span className="text-xs font-medium text-slate-700">{fmtMDH(p.engagementCP)}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-xs text-slate-500">Engagement CE</span>
                            <span className="text-xs font-medium text-slate-700">{fmtMDH(p.engagementCE)}</span>
                          </div>
                        </div>
                      </div>

                      {/* Col 3: Taux & Ratios */}
                      <div className="p-5 border-b border-slate-100">
                        <h4 className="text-xs font-bold text-violet-600 uppercase tracking-wider mb-3 flex items-center gap-1.5">
                          <Percent className="w-3.5 h-3.5" /> Taux & Ratios
                        </h4>
                        <div className="space-y-3">
                          <div>
                            <div className="flex justify-between mb-1">
                              <span className="text-xs text-slate-500">Taux Engagement / Estimation</span>
                              <span className={`text-xs font-bold ${tEng != null ? (tEng > 100 ? 'text-red-600' : 'text-green-600') : 'text-slate-400'}`}>{fmtPct(tEng)}</span>
                            </div>
                            {tEng != null && (
                              <div className="w-full bg-slate-100 rounded-full h-1.5">
                                <div className={`h-1.5 rounded-full ${tEng > 100 ? 'bg-red-500' : 'bg-green-500'}`} style={{ width: `${Math.min(tEng, 100)}%` }} />
                              </div>
                            )}
                          </div>
                          <div>
                            <div className="flex justify-between mb-1">
                              <span className="text-xs text-slate-500">Taux Extraction / Estimation</span>
                              <span className={`text-xs font-bold ${tExt != null ? 'text-amber-600' : 'text-slate-400'}`}>{fmtPct(tExt)}</span>
                            </div>
                            {tExt != null && (
                              <div className="w-full bg-slate-100 rounded-full h-1.5">
                                <div className="h-1.5 rounded-full bg-amber-500" style={{ width: `${Math.min(tExt, 100)}%` }} />
                              </div>
                            )}
                          </div>
                          <div>
                            <div className="flex justify-between mb-1">
                              <span className="text-xs text-slate-500">Engagement / Budget Total</span>
                              <span className={`text-xs font-bold ${tEngBudg != null ? 'text-blue-600' : 'text-slate-400'}`}>{fmtPct(tEngBudg)}</span>
                            </div>
                            {tEngBudg != null && (
                              <div className="w-full bg-slate-100 rounded-full h-1.5">
                                <div className="h-1.5 rounded-full bg-blue-500" style={{ width: `${Math.min(tEngBudg, 100)}%` }} />
                              </div>
                            )}
                          </div>
                          <div className="grid grid-cols-2 gap-2 pt-1">
                            <div className="bg-slate-50 rounded-lg p-2 text-center">
                              <div className="text-[10px] text-slate-400">Eng. CP / CP</div>
                              <div className={`text-sm font-bold ${tEngCP != null ? 'text-indigo-600' : 'text-slate-400'}`}>{fmtPct(tEngCP)}</div>
                            </div>
                            <div className="bg-slate-50 rounded-lg p-2 text-center">
                              <div className="text-[10px] text-slate-400">Eng. CE / CE</div>
                              <div className={`text-sm font-bold ${tEngCE != null ? 'text-indigo-600' : 'text-slate-400'}`}>{fmtPct(tEngCE)}</div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Row 2: Jugement & Soumissionnaires & Marché */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-0">
                      {/* Jugement & Attributaire */}
                      <div className="p-5 border-r border-b border-slate-100">
                        <h4 className="text-xs font-bold text-amber-600 uppercase tracking-wider mb-3 flex items-center gap-1.5">
                          <Gavel className="w-3.5 h-3.5" /> Jugement & Attributaire
                        </h4>
                        <div className="space-y-2.5">
                          <div className="flex justify-between">
                            <span className="text-xs text-slate-500">Date Ouverture Plis</span>
                            <span className="text-xs font-semibold text-slate-800">{fmtDate(p.dateOuverture)}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-xs text-slate-500">Date Jugement</span>
                            <span className="text-xs font-semibold text-slate-800">{fmtDate(p.dateJugement)}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-xs text-slate-500">Délai Ouv. → Jugé</span>
                            <span className="text-xs font-bold text-indigo-600">{dOuvJug != null ? `${dOuvJug} jours` : '—'}</span>
                          </div>
                          <div className="h-px bg-slate-100 my-1" />
                          <div>
                            <span className="text-xs text-slate-500">Attributaire</span>
                            <div className="mt-1 text-sm font-semibold text-slate-800 bg-green-50 border border-green-200 rounded-lg px-3 py-2">
                              {p.attributaire || <span className="text-slate-400 italic">Non attribué</span>}
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Soumissionnaires */}
                      <div className="p-5 border-r border-b border-slate-100">
                        <h4 className="text-xs font-bold text-sky-600 uppercase tracking-wider mb-3 flex items-center gap-1.5">
                          <Users className="w-3.5 h-3.5" /> Soumissionnaires ({soum.nb})
                        </h4>
                        {soum.nb > 0 ? (
                          <div className="space-y-1.5">
                            {soum.noms.map((nom, i) => (
                              <div key={i} className="flex items-center gap-2 text-xs py-1.5 px-2 bg-sky-50 rounded-lg">
                                <div className="w-5 h-5 rounded-full bg-sky-200 text-sky-700 flex items-center justify-center text-[10px] font-bold flex-shrink-0">
                                  {i + 1}
                                </div>
                                <span className="text-slate-700 font-medium">{nom}</span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="text-center py-4 text-slate-400 text-xs">
                            <Users className="w-8 h-8 mx-auto mb-1 opacity-30" />
                            Aucun soumissionnaire enregistré
                          </div>
                        )}
                      </div>

                      {/* Marché & Engagement */}
                      <div className="p-5 border-b border-slate-100">
                        <h4 className="text-xs font-bold text-green-600 uppercase tracking-wider mb-3 flex items-center gap-1.5">
                          <FileSignature className="w-3.5 h-3.5" /> Marché & Engagement
                        </h4>
                        <div className="space-y-2.5">
                          <div className="flex justify-between">
                            <span className="text-xs text-slate-500">N° Marché</span>
                            <span className="text-xs font-semibold text-slate-800">{p.numMarche || '—'}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-xs text-slate-500">Date Engagement</span>
                            <span className="text-xs font-semibold text-slate-800">{fmtDate(p.dateEngagement)}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-xs text-slate-500">Délai Jugé → Engagé</span>
                            <span className="text-xs font-bold text-indigo-600">{dJugEng != null ? `${dJugEng} jours` : '—'}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-xs text-slate-500">Délai Ouv. → Engagé</span>
                            <span className="text-xs font-bold text-indigo-600">{dOuvEng != null ? `${dOuvEng} jours` : '—'}</span>
                          </div>
                          <div className="h-px bg-slate-100 my-1" />
                          <div className="flex justify-between">
                            <span className="text-xs text-slate-500">Montant Engagement</span>
                            <span className="text-xs font-bold text-green-700">{fmtMDH(p.montantEngagement)}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-xs text-slate-500">Engagement CP</span>
                            <span className="text-xs font-medium text-slate-700">{fmtMDH(p.engagementCP)}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-xs text-slate-500">Engagement CE</span>
                            <span className="text-xs font-medium text-slate-700">{fmtMDH(p.engagementCE)}</span>
                          </div>
                          {p.delaisExecution && (
                            <div className="flex justify-between">
                              <span className="text-xs text-slate-500">Délais d&apos;exécution</span>
                              <span className="text-xs font-medium text-slate-700">{p.delaisExecution}</span>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Objet complet */}
                    <div className="px-5 py-3 bg-slate-50/50">
                      <span className="text-[10px] text-slate-400 uppercase tracking-wider">Objet complet</span>
                      <p className="text-xs text-slate-700 mt-0.5 leading-relaxed">{p.objet}</p>
                    </div>
                  </div>
                  )}
                </div>
                );
              })}
            </div>
          </div>
          );
        })()}

        {/* ── Full-Screen View 5: Rapports ── */}
        {sidebarTab === 'reports' && (() => {
          /* ── Alert categories for report ── */
          const alertCats = [
            { key: 'juge-sans-engagement', label: 'Jugé sans engagement', color: '#d97706', count: filtered.filter(p => p.situationAvancement === 'Jugé' && (!p.montantEngagement || p.montantEngagement === 0)).length },
            { key: 'dao-non-publie', label: 'DAO CE non publié PMP', color: '#0891b2', count: filtered.filter(p => p.situationAvancement === 'DAO Envoyé au CE').length },
            { key: 'a-programmer', label: 'À programmer', color: '#6b7280', count: filtered.filter(p => p.situationAvancement === 'A programmer').length },
          ];
          const totalAlertCount = alertCats.reduce((s, a) => s + a.count, 0);
          const engRate = filteredKpis.totalEstimation > 0 ? Math.round(filteredKpis.totalEngagement / filteredKpis.totalEstimation * 100) : 0;

          const reportTypes = [
            { key: 'direction', icon: <FileText className="w-5 h-5" />, label: 'Reporting Direction – 1 page', desc: 'Synthèse exécutive A4', color: '#0f766e' },
            { key: 'synthese', icon: <BarChart3 className="w-5 h-5" />, label: 'Synthèse Générale', desc: 'Vue d\'ensemble complète', color: '#2563eb' },
            { key: 'entite', icon: <Building2 className="w-5 h-5" />, label: 'Par Entité', desc: 'Répartition par entité', color: '#16a34a' },
            { key: 'statut', icon: <ClipboardList className="w-5 h-5" />, label: 'Par Statut / Étape', desc: 'Pipeline et statuts', color: '#d97706' },
            { key: 'financier', icon: <Wallet className="w-5 h-5" />, label: 'Suivi Financier', desc: 'Budgets, engagement CP/CE et taux', color: '#0891b2' },
            { key: 'delais', icon: <Scale className="w-5 h-5" />, label: 'Analyse des Délais', desc: 'Ouv→Jugé, Jugé→Eng, Ouv→Eng', color: '#6366f1' },
            { key: 'fiches', icon: <FileSearch className="w-5 h-5" />, label: 'Fiches AO', desc: 'Fiche synthétique par AO', color: '#7c3aed' },
            { key: 'alertes', icon: <AlertTriangle className="w-5 h-5" />, label: 'Alertes', desc: 'Points d\'attention', color: '#dc2626' },
            { key: 'chrono', icon: <CalendarDays className="w-5 h-5" />, label: 'Chronologique', desc: 'Timeline mensuelle', color: '#0d9488' },
          ];

          /* ── Print-optimized header ── */
          const printHeader = (
            <div className="hidden print:block mb-8">
              <div className="flex items-center justify-between border-b-2 border-gray-800 pb-4 mb-4">
                <div className="flex items-center gap-4">
                  <div className="w-14 h-14 rounded-xl bg-gradient-to-br from-blue-600 to-violet-600 flex items-center justify-center">
                    <BarChart3 className="w-7 h-7 text-white" />
                  </div>
                  <div>
                    <h1 className="text-2xl font-bold text-gray-900">Office Régional de Mise en Valeur Agricole du Gharb</h1>
                    <p className="text-sm text-gray-600 font-medium">Plan de Passation des Marchés — Exercice {selectedYear}</p>
                  </div>
                </div>
                <div className="text-right text-xs text-gray-500">
                  <p>Rapport généré le {new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })}</p>
                  <p>à {new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</p>
                </div>
              </div>
            </div>
          );

          /* ── Action bar for print/export ── */
          const actionBar = (
            <div className="print:hidden flex items-center justify-between bg-white rounded-xl border border-slate-200 shadow-sm px-5 py-3 mt-6">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Eye className="w-4 h-4" />
                <span>{filtered.length} AO · {reportTypes.find(r => r.key === reportType)?.label}</span>
              </div>
              <div className="flex items-center gap-2">
                <Button onClick={() => setSidebarTab('dashboard')} variant="outline" className="h-8 text-xs gap-1.5 border-slate-200 hover:bg-slate-50">
                  <BarChart3 className="w-3.5 h-3.5" />Retour Vue d&apos;ensemble
                </Button>
                <Button onClick={exportToExcel} variant="outline" className="h-8 text-xs gap-1.5 border-slate-200 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-200">
                  <Download className="w-3.5 h-3.5" />Exporter CSV
                </Button>
                <Button onClick={() => window.print()} className="h-8 text-xs gap-1.5 bg-gradient-to-r from-slate-700 to-slate-800 hover:from-slate-800 hover:to-slate-900 shadow-sm">
                  <Printer className="w-3.5 h-3.5" />Imprimer
                </Button>
              </div>
            </div>
          );

          return (
          <div className="min-h-screen bg-slate-50 text-slate-800 animate-fade-in-up">
            {/* ── Print-specific CSS ── */}
            <style>{`
              @media print {
                @page { size: A4 landscape; margin: 9mm; }
                html, body, #__next { width: 100% !important; height: auto !important; min-height: 0 !important; margin: 0 !important; padding: 0 !important; }
                body { overflow: visible !important; background: #fff !important; }
                body * { visibility: visible !important; }
                aside, .print\\:hidden, .no-print { display: none !important; }
                main { display: block !important; width: 100% !important; max-width: none !important; height: auto !important; min-height: 0 !important; margin: 0 !important; padding: 0 !important; overflow: visible !important; }
                main > div, main section, main article, main .flex-1, main .min-h-screen { height: auto !important; min-height: 0 !important; max-height: none !important; overflow: visible !important; }
                [class*="overflow-auto"], [class*="overflow-hidden"], [class*="overflow-x-hidden"], [class*="overflow-y-auto"] { overflow: visible !important; max-height: none !important; }
                [class*="sticky"], [class*="fixed"] { position: static !important; }
                .print\\:break-before { break-before: page !important; page-break-before: always !important; }
                .print\\:break-after { break-after: page !important; page-break-after: always !important; }
                .print\\:no-break { break-inside: avoid !important; page-break-inside: avoid !important; }
                .shadow-sm, .shadow-lg, .shadow-xl { box-shadow: none !important; }
                [class*="backdrop-blur"] { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; }
                .max-w-\\[1800px\\], .max-w-\\[1400px\\] { max-width: none !important; width: 100% !important; }
                /* Prevent progress bars and delay cards from splitting across pages */
                .print-rates-grid, .print-delays-grid {
                  display: block !important;
                  font-size: 0 !important;
                }
                .print-rates-grid > *, .print-delays-grid > * {
                  display: inline-block !important;
                  vertical-align: top !important;
                  width: calc(50% - 8px) !important;
                  margin: 0 4px 8px !important;
                  break-inside: avoid !important;
                  page-break-inside: avoid !important;
                  -webkit-column-break-inside: avoid !important;
                  font-size: 10pt !important;
                }
                .print-keep-card {
                  break-inside: avoid !important;
                  page-break-inside: avoid !important;
                  -webkit-column-break-inside: avoid !important;
                }
                /* Keep KPI cards intact when the report spans printed pages */
                .print-kpi-grid { display: block !important; font-size: 0 !important; }
                .print-kpi-grid > * {
                  display: inline-block !important;
                  vertical-align: top !important;
                  width: calc(50% - 8px) !important;
                  margin: 0 4px 8px !important;
                  break-inside: avoid !important;
                  page-break-inside: avoid !important;
                  font-size: 10pt !important;
                }
                table { width: 100% !important; border-collapse: collapse !important; }
                thead { display: table-header-group !important; }
                tr, th, td { break-inside: avoid !important; page-break-inside: avoid !important; }
                .text-slate-300, .text-slate-400, .text-slate-500, .text-gray-300, .text-gray-400, .text-gray-500 { color: #222 !important; }
                * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
                /* Print only the one-page executive report when selected */
                body:has(.direction-report) * { visibility: hidden !important; }
                body:has(.direction-report) .direction-report, body:has(.direction-report) .direction-report * { visibility: visible !important; }
                body:has(.direction-report) .direction-report { position: fixed !important; inset: 0 !important; z-index: 99999 !important; width: 100% !important; height: 190mm !important; max-height: 190mm !important; margin: 0 !important; padding: 0 !important; overflow: hidden !important; break-inside: avoid !important; page-break-inside: avoid !important; font-size: 8pt !important; background: #fff !important; }
                body:has(.direction-report) { overflow: hidden !important; }
                .direction-report .direction-kpi { padding: 7px 9px !important; }
                .direction-report .direction-title { font-size: 19pt !important; }
              }
            `}</style>

            {/* ── Top Sticky Bar ── */}
            <div className="print:hidden sticky top-0 z-40 bg-white/80 backdrop-blur-xl border-b border-slate-200 shadow-sm">
              <div className="max-w-[1800px] mx-auto px-4 sm:px-6 lg:px-8 py-3">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-cyan-600 to-teal-600 flex items-center justify-center">
                      <FileText className="w-4 h-4 text-white" />
                    </div>
                    <div>
                      <h2 className="text-sm font-bold text-slate-800">Rapports</h2>
                      <p className="text-[10px] text-slate-500">Génération et impression des rapports PPM {selectedYear}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="relative">
                      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                      <Input placeholder="Rechercher..." className="pl-8 h-8 text-xs bg-slate-50 border-slate-200 text-slate-800 placeholder:text-slate-400 w-48" value={sidebarSearch} onChange={(e) => setSidebarSearch(e.target.value)} />
                    </div>
                  </div>
                </div>
              </div>
              {/* Filter Bar */}
              <div className="max-w-[1800px] mx-auto px-4 sm:px-6 lg:px-8 pb-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <Select value={filterEntity} onValueChange={setFilterEntity}>
                    <SelectTrigger className="h-7 text-[10px] w-[130px] bg-white border-slate-200"><SelectValue placeholder="Entité" /></SelectTrigger>
                    <SelectContent>{entities.map(e => <SelectItem key={e} value={e} className="text-[10px]"><span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full" style={{backgroundColor: entityColorMap[e]}} />{e}</span></SelectItem>)}<SelectItem value="all" className="text-[10px]">Toutes les entités</SelectItem></SelectContent>
                  </Select>
                  <Select value={filterStatus} onValueChange={setFilterStatus}>
                    <SelectTrigger className="h-7 text-[10px] w-[140px] bg-white border-slate-200"><SelectValue placeholder="Statut" /></SelectTrigger>
                    <SelectContent>{statuses.map(s => <SelectItem key={s} value={s} className="text-[10px]"><span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full" style={{backgroundColor: statusColor[s]}} />{s}</span></SelectItem>)}<SelectItem value="all" className="text-[10px]">Tous les statuts</SelectItem></SelectContent>
                  </Select>
                  <Select value={filterNature} onValueChange={setFilterNature}>
                    <SelectTrigger className="h-7 text-[10px] w-[120px] bg-white border-slate-200"><SelectValue placeholder="Nature" /></SelectTrigger>
                    <SelectContent>{natures.map(n => <SelectItem key={n} value={n} className="text-[10px]">{n}</SelectItem>)}<SelectItem value="all" className="text-[10px]">Toutes natures</SelectItem></SelectContent>
                  </Select>
                  <Select value={filterType} onValueChange={setFilterType}>
                    <SelectTrigger className="h-7 text-[10px] w-[120px] bg-white border-slate-200"><SelectValue placeholder="Type" /></SelectTrigger>
                    <SelectContent>{types.map(t => <SelectItem key={t} value={t} className="text-[10px]">{t}</SelectItem>)}<SelectItem value="all" className="text-[10px]">Tous types</SelectItem></SelectContent>
                  </Select>
                  <Select value={filterProgramme} onValueChange={setFilterProgramme}>
                    <SelectTrigger className="h-7 text-[10px] w-[120px] bg-white border-slate-200"><SelectValue placeholder="Programme" /></SelectTrigger>
                    <SelectContent>{programmes.map(p => <SelectItem key={p} value={p} className="text-[10px]">{p}</SelectItem>)}<SelectItem value="all" className="text-[10px]">Tous programmes</SelectItem></SelectContent>
                  </Select>
                  <Select value={filterProjet} onValueChange={setFilterProjet}>
                    <SelectTrigger className="h-7 text-[10px] w-[140px] bg-white border-slate-200"><SelectValue placeholder="Projet" /></SelectTrigger>
                    <SelectContent>{projets.map(p => <SelectItem key={p} value={p} className="text-[10px]">{p}</SelectItem>)}<SelectItem value="all" className="text-[10px]">Tous AO</SelectItem></SelectContent>
                  </Select>
                  <Select value={filterSource} onValueChange={setFilterSource}>
                    <SelectTrigger className="h-7 text-[10px] w-[140px] bg-white border-slate-200"><SelectValue placeholder="Source financement" /></SelectTrigger>
                    <SelectContent>{sources.map(s => <SelectItem key={s} value={s} className="text-[10px]">{s}</SelectItem>)}<SelectItem value="all" className="text-[10px]">Toutes sources</SelectItem></SelectContent>
                  </Select>
                  <Select value={filterAttributaire} onValueChange={setFilterAttributaire}>
                    <SelectTrigger className="h-7 text-[10px] w-[160px] bg-white border-slate-200"><SelectValue placeholder="Attributaire" /></SelectTrigger>
                    <SelectContent>{attributaires.map(a => <SelectItem key={a} value={a} className="text-[10px]">{a}</SelectItem>)}<SelectItem value="all" className="text-[10px]">Tous attributaires</SelectItem></SelectContent>
                  </Select>
                  {hasActiveFilters && (
                    <Button variant="ghost" size="sm" onClick={clearAllFilters} className="h-7 text-[10px] text-red-500 hover:text-red-700 hover:bg-red-50 gap-1">
                      <X className="w-3 h-3" />Réinitialiser
                    </Button>
                  )}
                  <span className="text-[10px] text-slate-400 ml-auto">{filtered.length} / {projects.length} AO</span>
                </div>
              </div>
            </div>

            {/* ── Report Type Selector ── */}
            <div className="print:hidden max-w-[1800px] mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-2">
              <div className="flex gap-2 overflow-x-auto pb-2 custom-scrollbar">
                {reportTypes.map(rt => (
                  <button
                    key={rt.key}
                    onClick={() => setReportType(rt.key)}
                    className={`shrink-0 flex items-center gap-3 px-4 py-3 rounded-xl border-2 transition-all duration-200 cursor-pointer min-w-[180px]
                      ${reportType === rt.key
                        ? 'bg-white shadow-lg -translate-y-0.5'
                        : 'bg-white/60 border-transparent hover:bg-white hover:shadow-md hover:-translate-y-0.5'
                      }`}
                    style={{ borderColor: reportType === rt.key ? rt.color : 'transparent' }}
                  >
                    <div className={`w-9 h-9 rounded-lg flex items-center justify-center transition-all duration-200
                      ${reportType === rt.key ? 'text-white shadow-sm' : 'bg-slate-100 text-slate-500'}`}
                      style={{ backgroundColor: reportType === rt.key ? rt.color : undefined }}
                    >
                      {rt.icon}
                    </div>
                    <div className="text-left">
                      <p className={`text-xs font-semibold transition-colors ${reportType === rt.key ? 'text-slate-900' : 'text-slate-600'}`}>{rt.label}</p>
                      <p className="text-[9px] text-slate-400">{rt.desc}</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* ── Report Content Area ── */}
            <div className="max-w-[1800px] mx-auto px-4 sm:px-6 lg:px-8 py-4 space-y-6">

              {printHeader}


              {/* REPORTING EXECUTIF DIRECTION — UNE PAGE */}
              {reportType === 'direction' && (() => {
                const total = filtered.length;
                const count = (status: string) => filtered.filter(p => p.situationAvancement === status).length;
                const attributed = filtered.filter(p => Boolean(p.attributaire && p.attributaire.trim())).length;
                const engaged = count('Engagé');
                const judged = count('Jugé') + engaged;
                const unsuccessful = count('Infructueux');
                const cancelled = count('Annulé');
                const pending = filtered.filter(p => ['A programmer','DAO Envoyé au CE','Publié sur PMP','Ouvert','En cours de jugement'].includes(p.situationAvancement)).length;
                const rate = (n: number, d: number) => d > 0 ? Math.round(n / d * 100) : 0;
                const topEntities = Object.entries(filtered.reduce((acc, p) => {
                  const key = p.entite || 'Non renseignée';
                  if (!acc[key]) acc[key] = { count: 0, engagement: 0, montantExtrait: 0 };
                  acc[key].count += 1;
                  acc[key].engagement += p.montantEngagement || 0;
                  acc[key].montantExtrait += p.montantExtrait || 0;
                  return acc;
                }, {} as Record<string, {count:number; engagement:number}>)).sort((a,b) => b[1].engagement - a[1].engagement).slice(0,4);
                const topWinners = Object.entries(filtered.reduce((acc, p) => {
                  const name = p.attributaire?.trim();
                  if (!name) return acc;
                  if (!acc[name]) acc[name] = { count: 0, amount: 0, montantExtrait: 0 };
                  acc[name].count += 1;
                  acc[name].amount += p.montantEngagement || 0;
                  acc[name].montantExtrait += p.montantExtrait || 0;
                  return acc;
                }, {} as Record<string, {count:number; amount:number}>)).sort((a,b) => b[1].amount - a[1].amount).slice(0,5);
                const financial = [
                  {label:'Budget CP + CE', value:filteredKpis.totalBudget, color:'#1d4ed8'},
                  {label:'Estimation administrative', value:filteredKpis.totalEstimation, color:'#b45309'},
                  {label:'Engagements', value:filteredKpis.totalEngagement, color:'#15803d'},
                  {label:'Montant extrait', value:filteredKpis.totalMontantExtrait, color:'#b45309'},
                ];
                const pipeline = [
                  {label:'Engagés', value:engaged, color:'#16a34a'},
                  {label:'Jugés', value:count('Jugé'), color:'#2563eb'},
                  {label:'En cours', value:count('En cours de jugement') + count('Ouvert'), color:'#d97706'},
                  {label:'Infructueux', value:unsuccessful, color:'#dc2626'},
                  {label:'Annulés', value:cancelled, color:'#64748b'},
                ];
                return (
                  <div className="direction-report bg-white text-slate-800 rounded-xl border border-slate-200 p-5 shadow-sm space-y-3">
                    <div className="flex items-start justify-between border-b-2 border-slate-800 pb-3">
                      <div>
                        <div className="text-[9px] font-bold tracking-[0.22em] text-teal-700 uppercase">Office Régional de Mise en Valeur Agricole du Gharb</div>
                        <h2 className="direction-title text-2xl font-extrabold tracking-tight text-slate-900 mt-1">Reporting exécutif – Plan de Passation des Marchés</h2>
                        <p className="text-xs text-slate-500 mt-1">Exercice {selectedYear} · Situation consolidée des appels d’offres</p>
                      </div>
                      <div className="text-right text-[10px] text-slate-500">
                        <div className="font-bold text-slate-800">NOTE À LA DIRECTION</div>
                        <div>Édité le {new Date().toLocaleDateString('fr-FR')}</div>
                        <div>{total} AO dans le périmètre affiché</div>
                      </div>
                    </div>
                    <div className="grid grid-cols-4 gap-2">
                      {[
                        {label:'Appels d’offres',value:String(total),sub:'Volume suivi',color:'#1d4ed8'},
                        {label:'Attributaires désignés',value:String(attributed),sub:rate(attributed,total)+'% des AO',color:'#0f766e'},
                        {label:'Marchés engagés',value:String(engaged),sub:rate(engaged,total)+'% des AO',color:'#15803d'},
                        {label:'Procédures infructueuses',value:String(unsuccessful),sub:rate(unsuccessful,total)+'% des AO',color:'#dc2626'},
                      ].map(k => <div key={k.label} className="direction-kpi rounded-lg border border-slate-200 bg-slate-50">
                        <div className="text-[9px] uppercase tracking-wide text-slate-500">{k.label}</div>
                        <div className="text-2xl font-extrabold mt-1" style={{color:k.color}}>{k.value}</div>
                        <div className="text-[9px] text-slate-500">{k.sub}</div>
                      </div>)}
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {financial.map(k => <div key={k.label} className="rounded-lg p-3 border border-slate-200 bg-white">
                        <div className="text-[9px] uppercase tracking-wide text-slate-500">{k.label}</div>
                        <div className="text-lg font-extrabold mt-1" style={{color:k.color}}>{fmtMDH(k.value)}</div>
                      </div>)}
                    </div>
                    <div className="grid grid-cols-12 gap-3">
                      <div className="col-span-7 rounded-lg border border-slate-200 p-3">
                        <div className="text-[10px] font-bold uppercase tracking-wide text-slate-700 mb-2">État d’avancement des procédures</div>
                        <div className="flex h-3 overflow-hidden rounded-full bg-slate-100">
                          {pipeline.map(x => <div key={x.label} title={x.label + ': ' + x.value} style={{width:(total ? x.value/total*100 : 0)+'%',backgroundColor:x.color}} />)}
                        </div>
                        <div className="grid grid-cols-2 gap-x-3 gap-y-1 mt-2">
                          {pipeline.map(x => <div key={x.label} className="flex items-center justify-between text-[9px]">
                            <span className="flex items-center gap-1.5 text-slate-600"><i className="inline-block w-2 h-2 rounded-full" style={{backgroundColor:x.color}} />{x.label}</span>
                            <strong>{x.value} <span className="font-normal text-slate-400">({rate(x.value,total)}%)</span></strong>
                          </div>)}
                        </div>
                        <div className="border-t border-slate-100 mt-2 pt-2 flex justify-between text-[9px]">
                          <span className="text-slate-500">Jugés ou engagés</span><strong>{judged} / {total} · {rate(judged,total)}%</strong>
                          <span className="text-slate-500">En attente / à suivre</span><strong>{pending}</strong>
                        </div>
                      </div>
                      <div className="col-span-5 rounded-lg border border-slate-200 p-3">
                        <div className="text-[10px] font-bold uppercase tracking-wide text-slate-700 mb-2">Performance financière</div>
                        <div className="flex justify-between text-[9px] mb-1"><span className="text-slate-500">Taux d’engagement sur estimation</span><strong className="text-green-700">{rate(filteredKpis.totalEngagement,filteredKpis.totalEstimation)}%</strong></div>
                        <div className="h-2 rounded-full bg-slate-100 overflow-hidden"><div className="h-full bg-green-600 rounded-full" style={{width:Math.min(100,rate(filteredKpis.totalEngagement,filteredKpis.totalEstimation))+'%'}} /></div>
                        <div className="grid grid-cols-2 gap-2 mt-3">
                          <div><div className="text-[9px] text-slate-500">CP engagé / CP</div><strong className="text-xs">{rate(filteredKpis.totalEngagementCP,filteredKpis.totalCP)}%</strong></div>
                          <div><div className="text-[9px] text-slate-500">CE engagé / CE</div><strong className="text-xs">{rate(filteredKpis.totalEngagementCE,filteredKpis.totalCE)}%</strong></div>
                          <div><div className="text-[9px] text-slate-500">Reste à engager</div><strong className="text-xs">{fmtMDH(Math.max(0,filteredKpis.totalEstimation-filteredKpis.totalEngagement))}</strong></div>
                          <div><div className="text-[9px] text-slate-500">Montant extrait</div><strong className="text-xs">{fmtMDH(filteredKpis.totalMontantExtrait)}</strong></div>
                        </div>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-lg border border-slate-200 p-3">
                        <div className="text-[10px] font-bold uppercase tracking-wide text-slate-700 mb-2">Entités – principaux engagements</div>
                        <table className="w-full text-[9px]"><thead><tr className="text-slate-400 border-b"><th className="text-left py-1">Entité</th><th className="text-center">AO</th><th className="text-right">Engagement</th><th className="text-right">Montant extrait</th></tr></thead>
                          <tbody>{topEntities.length ? topEntities.map(([name,v]) => <tr key={name} className="border-b border-slate-50"><td className="py-1 font-medium">{name}</td><td className="text-center">{v.count}</td><td className="text-right font-semibold text-green-700">{fmtMDH(v.engagement)}</td><td className="text-right font-semibold text-amber-700">{fmtMDH(v.montantExtrait)}</td></tr>) : <tr><td colSpan={3} className="py-2 text-slate-400">Aucune donnée</td></tr>}</tbody>
                        </table>
                      </div>
                      <div className="rounded-lg border border-slate-200 p-3">
                        <div className="text-[10px] font-bold uppercase tracking-wide text-slate-700 mb-2">Entreprises attributaires – classement par montant</div>
                        <table className="w-full text-[9px]"><thead><tr className="text-slate-400 border-b"><th className="text-left py-1">Attributaire</th><th className="text-center">AO</th><th className="text-right">Engagement</th><th className="text-right">Montant extrait</th></tr></thead>
                          <tbody>{topWinners.length ? topWinners.map(([name,v]) => <tr key={name} className="border-b border-slate-50"><td className="py-1 font-medium max-w-[220px] truncate">{name}</td><td className="text-center">{v.count}</td><td className="text-right font-semibold text-teal-700">{fmtMDH(v.amount)}</td><td className="text-right font-semibold text-amber-700">{fmtMDH(v.montantExtrait)}</td></tr>) : <tr><td colSpan={3} className="py-2 text-slate-400">Aucun attributaire renseigné</td></tr>}</tbody>
                        </table>
                      </div>
                    </div>
                    <div className="flex items-center justify-between border-t border-slate-200 pt-2 text-[8px] text-slate-500">
                      <span>Source : application ORMVAG PPM · Exercice {selectedYear} · Filtres actifs appliqués au reporting</span>
                      <span>DPF – Document de pilotage interne</span>
                    </div>
                  </div>
                );
              })()}

              {/* ════════════════════════════════════════════════════
                  📊 SYNTHÈSE GÉNÉRALE
              ════════════════════════════════════════════════════ */}
              {reportType === 'synthese' && (
                <div className="space-y-6">
                  {/* Professional header */}
                  <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="bg-gradient-to-r from-slate-800 to-slate-900 px-6 py-5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-4">
                          <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-sm flex items-center justify-center">
                            <BarChart3 className="w-6 h-6 text-white" />
                          </div>
                          <div>
                            <h2 className="text-lg font-bold text-white">Rapport de Synthèse Générale</h2>
                            <p className="text-xs text-slate-300">Plan de Passation des Marchés — ORMVAG — Exercice {selectedYear}</p>
                          </div>
                        </div>
                        <div className="text-right text-xs text-slate-400">
                          <p>{new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })}</p>
                          <p>{filtered.length} AO analysés</p>
                        </div>
                      </div>
                    </div>

                    {/* KPI Cards - Row 1: Key Numbers */}
                    <div className="p-6">
                      <div className="flex items-center gap-2 mb-4">
                        <Hash className="w-4 h-4 text-slate-500" />
                        <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wide">Indicateurs Clés — Nombres</h3>
                      </div>
                      <div className="print-kpi-grid grid grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-3">
                        {(() => {
                          const engages = filtered.filter(p => p.situationAvancement === 'Engagé');
                          const juges = filtered.filter(p => p.situationAvancement === 'Jugé');
                          const enCoursJ = filtered.filter(p => p.situationAvancement === 'En cours de jugement');
                          const infructueux = filtered.filter(p => p.situationAvancement === 'Infructueux');
                          const annules = filtered.filter(p => p.situationAvancement === 'Annulé');
                          const publies = filtered.filter(p => p.situationAvancement === 'Publié sur PMP');
                          const daoCE = filtered.filter(p => p.situationAvancement === 'DAO Envoyé au CE');
                          const aProg = filtered.filter(p => p.situationAvancement === 'A programmer');
                          const avecJugement = filtered.filter(p => p.dateJugement);
                          const avecEngagement = filtered.filter(p => p.dateEngagement && p.montantEngagement > 0);
                          const avecAttributaire = filtered.filter(p => p.attributaire);
                          const avecMarche = filtered.filter(p => p.numMarche);
                          const totalSoums = soumissionnaireData?.totalSoumissionnaires ?? 0;
                          const kpis = [
                            { label: 'Total AO', value: filteredKpis.totalProjects, pct: null, sub: `${entities.length} entités`, bg: 'from-blue-50 to-blue-100/50', border: 'border-blue-100', iconBg: 'bg-blue-500/10', iconColor: 'text-blue-600', icon: <FileText className="w-4 h-4" /> },
                            { label: 'AO Ouverts', value: aoOuvertCount, pct: filteredKpis.totalProjects > 0 ? Math.round(aoOuvertCount/filteredKpis.totalProjects*100) : 0, sub: `Eng+Jug+ECJ+Infr+Ann`, bg: 'from-cyan-50 to-cyan-100/50', border: 'border-cyan-100', iconBg: 'bg-cyan-500/10', iconColor: 'text-cyan-600', icon: <FolderOpen className="w-4 h-4" /> },
                            { label: 'Engagés', value: engages.length, pct: filteredKpis.totalProjects > 0 ? Math.round(engages.length/filteredKpis.totalProjects*100) : 0, sub: `${avecAttributaire.length} avec attributaire`, bg: 'from-green-50 to-green-100/50', border: 'border-green-100', iconBg: 'bg-green-500/10', iconColor: 'text-green-600', icon: <CheckCircle2 className="w-4 h-4" /> },
                            { label: 'Jugés', value: juges.length, pct: filteredKpis.totalProjects > 0 ? Math.round(juges.length/filteredKpis.totalProjects*100) : 0, sub: `${avecAttributaire.length} avec attributaire`, bg: 'from-indigo-50 to-indigo-100/50', border: 'border-indigo-100', iconBg: 'bg-indigo-500/10', iconColor: 'text-indigo-600', icon: <Gavel className="w-4 h-4" /> },
                            { label: 'En cours Jugement', value: enCoursJ.length, pct: filteredKpis.totalProjects > 0 ? Math.round(enCoursJ.length/filteredKpis.totalProjects*100) : 0, sub: `${avecJugement.length} jugés au total`, bg: 'from-amber-50 to-amber-100/50', border: 'border-amber-100', iconBg: 'bg-amber-500/10', iconColor: 'text-amber-600', icon: <Clock className="w-4 h-4" /> },
                            { label: 'Infructueux', value: infructueux.length, pct: filteredKpis.totalProjects > 0 ? Math.round(infructueux.length/filteredKpis.totalProjects*100) : 0, sub: `${filteredKpis.totalProjects > 0 ? Math.round(infructueux.length/filteredKpis.totalProjects*100) : 0}% du total`, bg: 'from-red-50 to-red-100/50', border: 'border-red-100', iconBg: 'bg-red-500/10', iconColor: 'text-red-600', icon: <XCircle className="w-4 h-4" /> },
                            { label: 'Annulés', value: annules.length, pct: filteredKpis.totalProjects > 0 ? Math.round(annules.length/filteredKpis.totalProjects*100) : 0, sub: infructueux.length + annules.length > 0 ? `${infructueux.length + annules.length} échoués` : 'Aucun', bg: 'from-rose-50 to-rose-100/50', border: 'border-rose-100', iconBg: 'bg-rose-500/10', iconColor: 'text-rose-600', icon: <Ban className="w-4 h-4" /> },
                            { label: 'AO Restants', value: aoRestantsCount, pct: filteredKpis.totalProjects > 0 ? Math.round(aoRestantsCount/filteredKpis.totalProjects*100) : 0, sub: `PPM+DAO+À prog`, bg: 'from-orange-50 to-orange-100/50', border: 'border-orange-100', iconBg: 'bg-orange-500/10', iconColor: 'text-orange-600', icon: <ListTodo className="w-4 h-4" /> },
                            { label: 'Marchés Conclus', value: avecMarche.length, pct: filteredKpis.totalProjects > 0 ? Math.round(avecMarche.length/filteredKpis.totalProjects*100) : 0, sub: `${avecEngagement.length} engagés au total`, bg: 'from-teal-50 to-teal-100/50', border: 'border-teal-100', iconBg: 'bg-teal-500/10', iconColor: 'text-teal-600', icon: <FileSignature className="w-4 h-4" /> },
                          ];
                          return kpis.map((k, i) => (
                            <div key={i} className={`bg-gradient-to-br ${k.bg} rounded-xl p-3.5 border ${k.border}`}>
                              <div className="flex items-center gap-2 mb-1.5">
                                <div className={`w-7 h-7 rounded-lg ${k.iconBg} flex items-center justify-center ${k.iconColor}`}>{k.icon}</div>
                                <span className="text-[9px] font-semibold text-slate-500 uppercase tracking-wide">{k.label}</span>
                              </div>
                              <div className="flex items-end gap-2">
                                <p className="text-xl font-bold text-slate-900">{k.value}</p>
                                {k.pct !== null && <span className="text-xs font-bold text-slate-500 mb-0.5">{k.pct}%</span>}
                              </div>
                              <p className="text-[9px] text-slate-400 mt-0.5">{k.sub}</p>
                            </div>
                          ));
                        })()}
                      </div>

                      {/* KPI Cards - Row 2: Key Amounts */}
                      <div className="flex items-center gap-2 mb-4 mt-6">
                        <Banknote className="w-4 h-4 text-slate-500" />
                        <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wide">Indicateurs Clés — Montants (MDH)</h3>
                      </div>
                      <div className="print-kpi-grid grid grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-3">
                        {(() => {
                          const engages = filtered.filter(p => p.situationAvancement === 'Engagé');
                          const juges = filtered.filter(p => p.situationAvancement === 'Jugé');
                          const aoOuverts = filtered.filter(p => ['En cours de jugement','Jugé','Engagé','Infructueux','Annulé'].includes(p.situationAvancement));
                          const engCP = filtered.reduce((s,p) => s + (p.engagementCP||0), 0);
                          const engCE = filtered.reduce((s,p) => s + (p.engagementCE||0), 0);
                          const estEngages = engages.reduce((s,p) => s + (p.estimationAdmin||0), 0);
                          const engEngages = engages.reduce((s,p) => s + (p.montantEngagement||0), 0);
                          const estJuges = juges.reduce((s,p) => s + (p.estimationAdmin||0), 0);
                          const estOuverts = aoOuverts.reduce((s,p) => s + (p.estimationAdmin||0), 0);
                          const resteAEngager = filteredKpis.totalEstimation - filteredKpis.totalEngagement;
                          const montantKpis = [
                            { label: 'Budget Total (CP+CE)', value: fmtMDH(filteredKpis.totalBudget), pct: null, sub: `CP: ${fmtMDH(filteredKpis.totalCP)} · CE: ${fmtMDH(filteredKpis.totalCE)}`, bg: 'from-violet-50 to-violet-100/50', border: 'border-violet-100', iconBg: 'bg-violet-500/10', iconColor: 'text-violet-600', icon: <Wallet className="w-4 h-4" /> },
                            { label: 'Estimation Admin.', value: fmtMDH(filteredKpis.totalEstimation), pct: filteredKpis.totalBudget > 0 ? Math.round(filteredKpis.totalEstimation/filteredKpis.totalBudget*100) : 0, sub: `${filteredKpis.totalProjects} AO`, bg: 'from-amber-50 to-amber-100/50', border: 'border-amber-100', iconBg: 'bg-amber-500/10', iconColor: 'text-amber-600', icon: <TrendingUp className="w-4 h-4" /> },
                            { label: 'Montant Extrait', value: fmtMDH(filteredKpis.totalMontantExtrait), pct: filteredKpis.totalEstimation > 0 ? Math.round(filteredKpis.totalMontantExtrait/filteredKpis.totalEstimation*100) : 0, sub: 'Total montants extraits', bg: 'from-orange-50 to-orange-100/50', border: 'border-orange-100', iconBg: 'bg-orange-500/10', iconColor: 'text-orange-600', icon: <FileCheck className="w-4 h-4" /> },
                            { label: 'Engagements Total', value: fmtMDH(filteredKpis.totalEngagement), pct: filteredKpis.totalEstimation > 0 ? Math.round(filteredKpis.totalEngagement/filteredKpis.totalEstimation*100) : 0, sub: `CP: ${fmtMDH(engCP)} · CE: ${fmtMDH(engCE)}`, bg: 'from-green-50 to-green-100/50', border: 'border-green-100', iconBg: 'bg-green-500/10', iconColor: 'text-green-600', icon: <DollarSign className="w-4 h-4" /> },
                            { label: 'Eng. CP', value: fmtMDH(engCP), pct: filteredKpis.totalCP > 0 ? Math.round(engCP/filteredKpis.totalCP*100) : 0, sub: `Taux: ${filteredKpis.totalCP > 0 ? Math.round(engCP/filteredKpis.totalCP*100) : 0}% du CP`, bg: 'from-blue-50 to-blue-100/50', border: 'border-blue-100', iconBg: 'bg-blue-500/10', iconColor: 'text-blue-600', icon: <Percent className="w-4 h-4" /> },
                            { label: 'Eng. CE', value: fmtMDH(engCE), pct: filteredKpis.totalCE > 0 ? Math.round(engCE/filteredKpis.totalCE*100) : 0, sub: `Taux: ${filteredKpis.totalCE > 0 ? Math.round(engCE/filteredKpis.totalCE*100) : 0}% du CE`, bg: 'from-cyan-50 to-cyan-100/50', border: 'border-cyan-100', iconBg: 'bg-cyan-500/10', iconColor: 'text-cyan-600', icon: <Percent className="w-4 h-4" /> },
                            { label: 'Estim. Engagés', value: fmtMDH(estEngages), pct: filteredKpis.totalEstimation > 0 ? Math.round(estEngages/filteredKpis.totalEstimation*100) : 0, sub: `Engagé: ${fmtMDH(engEngages)}`, bg: 'from-emerald-50 to-emerald-100/50', border: 'border-emerald-100', iconBg: 'bg-emerald-500/10', iconColor: 'text-emerald-600', icon: <CheckCircle2 className="w-4 h-4" /> },
                            { label: 'Estim. Jugés', value: fmtMDH(estJuges), pct: filteredKpis.totalEstimation > 0 ? Math.round(estJuges/filteredKpis.totalEstimation*100) : 0, sub: `${juges.length} AO jugés`, bg: 'from-indigo-50 to-indigo-100/50', border: 'border-indigo-100', iconBg: 'bg-indigo-500/10', iconColor: 'text-indigo-600', icon: <Gavel className="w-4 h-4" /> },
                            { label: 'Estim. AO Ouverts', value: fmtMDH(estOuverts), pct: filteredKpis.totalEstimation > 0 ? Math.round(estOuverts/filteredKpis.totalEstimation*100) : 0, sub: `${aoOuvertCount} AO ouverts`, bg: 'from-sky-50 to-sky-100/50', border: 'border-sky-100', iconBg: 'bg-sky-500/10', iconColor: 'text-sky-600', icon: <FolderOpen className="w-4 h-4" /> },
                            { label: 'Reste à Engager', value: fmtMDH(resteAEngager), pct: filteredKpis.totalEstimation > 0 ? Math.round(resteAEngager/filteredKpis.totalEstimation*100) : 0, sub: `${filteredKpis.totalEstimation > 0 ? Math.round(resteAEngager/filteredKpis.totalEstimation*100) : 0}% de l\'estim.`, bg: 'from-rose-50 to-rose-100/50', border: 'border-rose-100', iconBg: 'bg-rose-500/10', iconColor: 'text-rose-600', icon: <ArrowLeftRight className="w-4 h-4" /> },
                          ];
                          return montantKpis.map((k, i) => (
                            <div key={i} className={`print-keep-card bg-gradient-to-br ${k.bg} rounded-xl p-3.5 border ${k.border}`}>
                              <div className="flex items-center gap-2 mb-1.5">
                                <div className={`w-7 h-7 rounded-lg ${k.iconBg} flex items-center justify-center ${k.iconColor}`}>{k.icon}</div>
                                <span className="text-[9px] font-semibold text-slate-500 uppercase tracking-wide">{k.label}</span>
                              </div>
                              <div className="flex items-end gap-2">
                                <p className="text-lg font-bold text-slate-900">{k.value}</p>
                                {k.pct !== null && <span className="text-xs font-bold text-slate-500 mb-0.5">{k.pct}%</span>}
                              </div>
                              <p className="text-[9px] text-slate-400 mt-0.5">{k.sub}</p>
                            </div>
                          ));
                        })()}
                      </div>

                      {/* Taux & Ratios Progress Bars */}
                      <div className="flex items-center gap-2 mb-4 mt-6">
                        <Percent className="w-4 h-4 text-slate-500" />
                        <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wide">Taux & Ratios</h3>
                      </div>
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        {(() => {
                          const engCP = filtered.reduce((s,p) => s + (p.engagementCP||0), 0);
                          const engCE = filtered.reduce((s,p) => s + (p.engagementCE||0), 0);
                          const tauxEngGlobal = filteredKpis.totalEstimation > 0 ? Math.round(filteredKpis.totalEngagement / filteredKpis.totalEstimation * 100) : 0;
                          const tauxEngCP = filteredKpis.totalCP > 0 ? Math.round(engCP / filteredKpis.totalCP * 100) : 0;
                          const tauxEngCE = filteredKpis.totalCE > 0 ? Math.round(engCE / filteredKpis.totalCE * 100) : 0;
                          const tauxJugement = filteredKpis.totalProjects > 0 ? Math.round(filtered.filter(p => p.dateJugement).length / filteredKpis.totalProjects * 100) : 0;
                          const tauxAttributaire = filteredKpis.totalProjects > 0 ? Math.round(filtered.filter(p => p.attributaire).length / filteredKpis.totalProjects * 100) : 0;
                          const tauxMarche = filteredKpis.totalProjects > 0 ? Math.round(filtered.filter(p => p.numMarche).length / filteredKpis.totalProjects * 100) : 0;
                          const tauxEchec = filteredKpis.totalProjects > 0 ? Math.round(((filteredStatusCount['Infructueux']||0) + (filteredStatusCount['Annulé']||0)) / filteredKpis.totalProjects * 100) : 0;
                          const rates = [
                            { label: 'Taux d\'engagement global', value: tauxEngGlobal, color: tauxEngGlobal >= 50 ? '#16a34a' : tauxEngGlobal >= 25 ? '#d97706' : '#dc2626', detail: `${fmtMDH(filteredKpis.totalEngagement)} / ${fmtMDH(filteredKpis.totalEstimation)}` },
                            { label: 'Taux engagement CP', value: tauxEngCP, color: tauxEngCP >= 50 ? '#16a34a' : tauxEngCP >= 25 ? '#d97706' : '#dc2626', detail: `${fmtMDH(engCP)} / ${fmtMDH(filteredKpis.totalCP)}` },
                            { label: 'Taux engagement CE', value: tauxEngCE, color: tauxEngCE >= 50 ? '#16a34a' : tauxEngCE >= 25 ? '#d97706' : '#dc2626', detail: `${fmtMDH(engCE)} / ${fmtMDH(filteredKpis.totalCE)}` },
                            { label: 'Taux de jugement', value: tauxJugement, color: tauxJugement >= 50 ? '#16a34a' : tauxJugement >= 25 ? '#d97706' : '#dc2626', detail: `${filtered.filter(p => p.dateJugement).length} / ${filteredKpis.totalProjects} AO` },
                            { label: 'Taux d\'attributaire', value: tauxAttributaire, color: tauxAttributaire >= 50 ? '#16a34a' : tauxAttributaire >= 25 ? '#d97706' : '#dc2626', detail: `${filtered.filter(p => p.attributaire).length} / ${filteredKpis.totalProjects} AO` },
                            { label: 'Taux de marchés conclus', value: tauxMarche, color: tauxMarche >= 50 ? '#16a34a' : tauxMarche >= 25 ? '#d97706' : '#dc2626', detail: `${filtered.filter(p => p.numMarche).length} / ${filteredKpis.totalProjects} AO` },
                            { label: 'Taux d\'échec (Infr.+Ann.)', value: tauxEchec, color: tauxEchec <= 10 ? '#16a34a' : tauxEchec <= 25 ? '#d97706' : '#dc2626', detail: `${(filteredStatusCount['Infructueux']||0) + (filteredStatusCount['Annulé']||0)} / ${filteredKpis.totalProjects} AO` },
                            { label: 'Taux AO restants (non lancés)', value: filteredKpis.totalProjects > 0 ? Math.round(((filteredStatusCount['Publié sur PMP']||0) + (filteredStatusCount['DAO Envoyé au CE']||0) + (filteredStatusCount['A programmer']||0)) / filteredKpis.totalProjects * 100) : 0, color: '#6366f1', detail: `${(filteredStatusCount['Publié sur PMP']||0) + (filteredStatusCount['DAO Envoyé au CE']||0) + (filteredStatusCount['A programmer']||0)} AO restants` },
                          ];
                          return rates.map((r, i) => (
                            <div key={i} className="print-keep-card bg-slate-50 rounded-xl p-3.5 border border-slate-100">
                              <div className="flex items-center justify-between mb-1.5">
                                <span className="text-[10px] font-semibold text-slate-700">{r.label}</span>
                                <span className="text-xs font-bold" style={{ color: r.color }}>{r.value}%</span>
                              </div>
                              <div className="h-2.5 bg-slate-200 rounded-full overflow-hidden">
                                <div className="h-full rounded-full transition-all duration-700" style={{ width: `${Math.min(100, r.value)}%`, backgroundColor: r.color }} />
                              </div>
                              <p className="text-[9px] text-slate-400 mt-1">{r.detail}</p>
                            </div>
                          ));
                        })()}
                      </div>

                      {/* Délais & Soumissionnaires Summary */}
                      <div className="flex items-center gap-2 mb-4 mt-6">
                        <Timer className="w-4 h-4 text-slate-500" />
                        <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wide">Délais Moyens & Soumissionnaires</h3>
                      </div>
                      <div className="print-delays-grid grid grid-cols-2 lg:grid-cols-4 gap-3">
                        {(() => {
                          const validOJ = filtered.filter(p => p.dateOuverture && p.dateJugement && new Date(p.dateOuverture) < new Date(p.dateJugement));
                          const validJE = filtered.filter(p => p.dateJugement && p.dateEngagement && new Date(p.dateJugement) < new Date(p.dateEngagement));
                          const validOE = filtered.filter(p => p.dateOuverture && p.dateEngagement && new Date(p.dateOuverture) < new Date(p.dateEngagement));
                          const avgOJ = validOJ.length > 0 ? Math.round(validOJ.reduce((s,p) => s + (new Date(p.dateJugement!).getTime() - new Date(p.dateOuverture!).getTime()) / 86400000, 0) / validOJ.length) : 0;
                          const avgJE = validJE.length > 0 ? Math.round(validJE.reduce((s,p) => s + (new Date(p.dateEngagement!).getTime() - new Date(p.dateJugement!).getTime()) / 86400000, 0) / validJE.length) : 0;
                          const avgOE = validOE.length > 0 ? Math.round(validOE.reduce((s,p) => s + (new Date(p.dateEngagement!).getTime() - new Date(p.dateOuverture!).getTime()) / 86400000, 0) / validOE.length) : 0;
                          return [
                            { label: 'Délai moyen Ouv.→Jugé', value: avgOJ > 0 ? `${avgOJ} j` : '—', sub: `${validOJ.length} AO exploitables`, bg: 'bg-blue-50', border: 'border-blue-100', iconBg: 'bg-blue-100', iconColor: 'text-blue-600', icon: <Scale className="w-3.5 h-3.5" /> },
                            { label: 'Délai moyen Jugé→Eng.', value: avgJE > 0 ? `${avgJE} j` : '—', sub: `${validJE.length} AO exploitables`, bg: 'bg-amber-50', border: 'border-amber-100', iconBg: 'bg-amber-100', iconColor: 'text-amber-600', icon: <Gavel className="w-3.5 h-3.5" /> },
                            { label: 'Délai moyen Ouv.→Eng.', value: avgOE > 0 ? `${avgOE} j` : '—', sub: `${validOE.length} AO exploitables`, bg: 'bg-indigo-50', border: 'border-indigo-100', iconBg: 'bg-indigo-100', iconColor: 'text-indigo-600', icon: <Clock className="w-3.5 h-3.5" /> },
                          ].map((k, i) => (
                            <div key={i} className={`print-keep-card ${k.bg} rounded-lg p-3 border ${k.border} flex items-center gap-3`}>
                              <div className={`w-8 h-8 rounded-lg ${k.iconBg} flex items-center justify-center ${k.iconColor}`}>{k.icon}</div>
                              <div>
                                <div className="text-[9px] text-slate-500 uppercase">{k.label}</div>
                                <div className="text-sm font-bold text-slate-800">{k.value}</div>
                                <div className="text-[8px] text-slate-400">{k.sub}</div>
                              </div>
                            </div>
                          ));
                        })()}
                      </div>
                    </div>
                  </div>

                  {/* Analyse par Entité */}
                  <div className="print:no-break bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Building2 className="w-4 h-4 text-slate-500" />
                        <h3 className="text-sm font-bold text-slate-800">Analyse par Entité — Nombres & Montants</h3>
                      </div>
                      <span className="text-[10px] text-slate-400">{entities.length} entités</span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-100">
                            <th className="px-4 py-2.5 text-left font-semibold text-slate-600">Entité</th>
                            <th className="px-4 py-2.5 text-center font-semibold text-slate-600">Nb AO</th>
                            <th className="px-4 py-2.5 text-center font-semibold text-slate-600">AO Ouverts</th>
                            <th className="px-4 py-2.5 text-center font-semibold text-slate-600">Engagés</th>
                            <th className="px-4 py-2.5 text-center font-semibold text-slate-600">Jugés</th>
                            <th className="px-4 py-2.5 text-center font-semibold text-slate-600">En cours Jug.</th>
                            <th className="px-4 py-2.5 text-center font-semibold text-slate-600">AO Restants</th>
                            <th className="px-4 py-2.5 text-right font-semibold text-slate-600">CP</th>
                            <th className="px-4 py-2.5 text-right font-semibold text-slate-600">CE</th>
                            <th className="px-4 py-2.5 text-right font-semibold text-slate-600">Estimation</th>
                            <th className="px-4 py-2.5 text-right font-semibold text-slate-600">Engagement</th>
                            <th className="px-4 py-2.5 text-right font-semibold text-slate-600">Montant extrait</th>
                            <th className="px-4 py-2.5 text-right font-semibold text-slate-600">Taux Eng.</th>
                          </tr>
                        </thead>
                        <tbody>
                          {entities.map(entity => {
                            const eProjects = filtered.filter(p => p.entite === entity);
                            const eCount = eProjects.length;
                            const eEngages = eProjects.filter(p => p.situationAvancement === 'Engagé').length;
                            const eJuges = eProjects.filter(p => p.situationAvancement === 'Jugé').length;
                            const eEnCoursJ = eProjects.filter(p => p.situationAvancement === 'En cours de jugement').length;
                            const eOuverts = eProjects.filter(p => ['En cours de jugement','Jugé','Engagé','Infructueux','Annulé'].includes(p.situationAvancement)).length;
                            const eRestants = eProjects.filter(p => ['Publié sur PMP','DAO Envoyé au CE','A programmer'].includes(p.situationAvancement)).length;
                            const eCP = eProjects.reduce((s,p) => s + (p.cp||0), 0);
                            const eCE = eProjects.reduce((s,p) => s + (p.ce||0), 0);
                            const eEstim = eProjects.reduce((s,p) => s + (p.estimationAdmin||0), 0);
                            const eEng = eProjects.reduce((s,p) => s + (p.montantEngagement||0), 0);
                            const eExtrait = eProjects.reduce((s,p) => s + (p.montantExtrait||0), 0);
                            const eTaux = eEstim > 0 ? Math.round(eEng / eEstim * 100) : 0;
                            return (
                              <tr key={entity} className="border-b border-slate-50 hover:bg-slate-50/50 transition-colors">
                                <td className="px-4 py-2.5">
                                  <div className="flex items-center gap-2">
                                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: entityColorMap[entity] }} />
                                    <span className="font-medium text-slate-700">{entity}</span>
                                  </div>
                                </td>
                                <td className="px-4 py-2.5 text-center font-semibold text-slate-800">{eCount}</td>
                                <td className="px-4 py-2.5 text-center">
                                  <span className={`inline-flex items-center justify-center min-w-[20px] px-1.5 py-0.5 rounded-full text-[10px] font-bold ${eOuverts > 0 ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-400'}`}>{eOuverts}</span>
                                </td>
                                <td className="px-4 py-2.5 text-center">
                                  <span className={`inline-flex items-center justify-center min-w-[20px] px-1.5 py-0.5 rounded-full text-[10px] font-bold ${eEngages > 0 ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-400'}`}>{eEngages}</span>
                                </td>
                                <td className="px-4 py-2.5 text-center">
                                  <span className={`inline-flex items-center justify-center min-w-[20px] px-1.5 py-0.5 rounded-full text-[10px] font-bold ${eJuges > 0 ? 'bg-indigo-100 text-indigo-700' : 'bg-slate-100 text-slate-400'}`}>{eJuges}</span>
                                </td>
                                <td className="px-4 py-2.5 text-center">
                                  <span className={`inline-flex items-center justify-center min-w-[20px] px-1.5 py-0.5 rounded-full text-[10px] font-bold ${eEnCoursJ > 0 ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-400'}`}>{eEnCoursJ}</span>
                                </td>
                                <td className="px-4 py-2.5 text-center">
                                  <span className={`inline-flex items-center justify-center min-w-[20px] px-1.5 py-0.5 rounded-full text-[10px] font-bold ${eRestants > 0 ? 'bg-orange-100 text-orange-700' : 'bg-slate-100 text-slate-400'}`}>{eRestants}</span>
                                </td>
                                <td className="px-4 py-2.5 text-right font-medium text-blue-600">{fmtNum(eCP)}</td>
                                <td className="px-4 py-2.5 text-right font-medium text-cyan-600">{fmtNum(eCE)}</td>
                                <td className="px-4 py-2.5 text-right font-medium text-amber-600">{fmtNum(eEstim)}</td>
                                <td className="px-4 py-2.5 text-right font-medium text-green-600">{fmtNum(eEng)}</td>
                                <td className="px-4 py-2.5 text-right font-semibold text-amber-700">{fmtNum(eExtrait)}</td>
                                <td className="px-4 py-2.5 text-right">
                                  <div className="flex items-center justify-end gap-1.5">
                                    <div className="w-14 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                                      <div className="h-full rounded-full" style={{ width: `${Math.min(100, eTaux)}%`, backgroundColor: eTaux >= 50 ? '#16a34a' : eTaux >= 25 ? '#d97706' : '#dc2626' }} />
                                    </div>
                                    <span className="font-bold text-[10px] w-8 text-right" style={{ color: eTaux >= 50 ? '#16a34a' : eTaux >= 25 ? '#d97706' : '#dc2626' }}>{eTaux}%</span>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                        <tfoot>
                          <tr className="bg-slate-50 font-semibold">
                            <td className="px-4 py-2.5 text-slate-800">Total</td>
                            <td className="px-4 py-2.5 text-center text-slate-800">{filteredKpis.totalProjects}</td>
                            <td className="px-4 py-2.5 text-center">
                              <span className="inline-flex items-center justify-center min-w-[20px] px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-700">{aoOuvertCount}</span>
                            </td>
                            <td className="px-4 py-2.5 text-center">
                              <span className="inline-flex items-center justify-center min-w-[20px] px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-green-100 text-green-700">{filtered.filter(p => p.situationAvancement === 'Engagé').length}</span>
                            </td>
                            <td className="px-4 py-2.5 text-center">
                              <span className="inline-flex items-center justify-center min-w-[20px] px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-700">{filtered.filter(p => p.situationAvancement === 'Jugé').length}</span>
                            </td>
                            <td className="px-4 py-2.5 text-center">
                              <span className="inline-flex items-center justify-center min-w-[20px] px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-700">{filtered.filter(p => p.situationAvancement === 'En cours de jugement').length}</span>
                            </td>
                            <td className="px-4 py-2.5 text-center">
                              <span className="inline-flex items-center justify-center min-w-[20px] px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-orange-100 text-orange-700">{aoRestantsCount}</span>
                            </td>
                            <td className="px-4 py-2.5 text-right text-blue-700">{fmtNum(filteredKpis.totalCP)}</td>
                            <td className="px-4 py-2.5 text-right text-cyan-700">{fmtNum(filteredKpis.totalCE)}</td>
                            <td className="px-4 py-2.5 text-right text-amber-700">{fmtNum(filteredKpis.totalEstimation)}</td>
                            <td className="px-4 py-2.5 text-right text-green-700">{fmtNum(filteredKpis.totalEngagement)}</td>
                            <td className="px-4 py-2.5 text-right">
                              {(() => {
                                const globalTaux = filteredKpis.totalEstimation > 0 ? Math.round(filteredKpis.totalEngagement / filteredKpis.totalEstimation * 100) : 0;
                                return (
                                  <div className="flex items-center justify-end gap-1.5">
                                    <div className="w-14 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                                      <div className="h-full rounded-full" style={{ width: `${Math.min(100, globalTaux)}%`, backgroundColor: globalTaux >= 50 ? '#16a34a' : globalTaux >= 25 ? '#d97706' : '#dc2626' }} />
                                    </div>
                                    <span className="font-bold text-[10px] w-8 text-right" style={{ color: globalTaux >= 50 ? '#16a34a' : globalTaux >= 25 ? '#d97706' : '#dc2626' }}>{globalTaux}%</span>
                                  </div>
                                );
                              })()}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>

                  {/* ── Synthèse par Nature ── */}
                  {(() => {
                    const syntheses = [
                      { title: 'Synthèse par Nature', icon: <Tag className="w-4 h-4 text-violet-600" />, data: filteredNatureBudget, colorDot: '#8b5cf6' },
                      { title: 'Synthèse par Source de Financement', icon: <Wallet className="w-4 h-4 text-emerald-600" />, data: filteredSourceBudget, colorDot: '#10b981' },
                      { title: 'Synthèse par Type', icon: <FileText className="w-4 h-4 text-blue-600" />, data: filteredTypeBudget, colorDot: '#3b82f6' },
                      { title: 'Synthèse par Programme', icon: <ClipboardList className="w-4 h-4 text-amber-600" />, data: filteredProgrammeBudget, colorDot: '#f59e0b' },
                      { title: 'Synthèse par Projet', icon: <FolderOpen className="w-4 h-4 text-cyan-600" />, data: filteredProjetBudget, colorDot: '#06b6d4' },
                    ];
                    return syntheses.map((synth, si) => {
                      const entries = Object.entries(synth.data).sort(([,a],[,b]) => b.estimation - a.estimation);
                      const totalEst = entries.reduce((s,[,d]) => s + d.estimation, 0);
                      const totalEng = entries.reduce((s,[,d]) => s + d.engagement, 0);
                      const totalCP = entries.reduce((s,[,d]) => s + d.cp, 0);
                      const totalCE = entries.reduce((s,[,d]) => s + d.ce, 0);
                      const totalCount = entries.reduce((s,[,d]) => s + d.count, 0);
                      const globalTaux = totalEst > 0 ? Math.round(totalEng / totalEst * 100) : 0;
                      return (
                        <div key={si} className="print:no-break bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                          <div className="px-5 py-3 border-b border-slate-100 flex items-center gap-2">
                            {synth.icon}
                            <h3 className="text-sm font-bold text-slate-800">{synth.title}</h3>
                            <span className="ml-auto text-[10px] text-slate-400">{entries.length} éléments · {totalCount} AO · Taux eng. global : <strong className={globalTaux >= 50 ? 'text-green-600' : globalTaux >= 25 ? 'text-amber-600' : 'text-red-600'}>{globalTaux}%</strong></span>
                          </div>
                          <div className="overflow-x-auto">
                            <table className="w-full text-xs">
                              <thead>
                                <tr className="bg-slate-50 border-b border-slate-100">
                                  <th className="px-4 py-2.5 text-left font-semibold text-slate-600">Désignation</th>
                                  <th className="px-3 py-2.5 text-center font-semibold text-slate-600">Nb AO</th>
                                  <th className="px-3 py-2.5 text-center font-semibold text-slate-600">% Nb</th>
                                  <th className="px-3 py-2.5 text-right font-semibold text-slate-600">CP (MDH)</th>
                                  <th className="px-3 py-2.5 text-right font-semibold text-slate-600">CE (MDH)</th>
                                  <th className="px-3 py-2.5 text-right font-semibold text-slate-600">Estimation (MDH)</th>
                                  <th className="px-3 py-2.5 text-right font-semibold text-slate-600">% Est.</th>
                                  <th className="px-3 py-2.5 text-right font-semibold text-slate-600">Engagement (MDH)</th>
                                  <th className="px-3 py-2.5 text-center font-semibold text-slate-600">Taux Eng.</th>
                                </tr>
                              </thead>
                              <tbody>
                                {entries.map(([name, d]) => {
                                  const taux = d.estimation > 0 ? Math.round(d.engagement / d.estimation * 100) : 0;
                                  const pctNb = totalCount > 0 ? (d.count / totalCount * 100).toFixed(1) : '0.0';
                                  const pctEst = totalEst > 0 ? (d.estimation / totalEst * 100).toFixed(1) : '0.0';
                                  return (
                                    <tr key={name} className="border-b border-slate-50 hover:bg-slate-50/50 transition-colors">
                                      <td className="px-4 py-2.5">
                                        <div className="flex items-center gap-2">
                                          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: synth.colorDot }} />
                                          <span className="font-semibold text-slate-700">{name}</span>
                                        </div>
                                      </td>
                                      <td className="px-3 py-2.5 text-center font-semibold text-slate-800">{d.count}</td>
                                      <td className="px-3 py-2.5 text-center text-slate-500">{pctNb}%</td>
                                      <td className="px-3 py-2.5 text-right font-medium text-blue-600">{fmtNum(d.cp)}</td>
                                      <td className="px-3 py-2.5 text-right font-medium text-indigo-600">{fmtNum(d.ce)}</td>
                                      <td className="px-3 py-2.5 text-right font-medium text-amber-600">{fmtNum(d.estimation)}</td>
                                      <td className="px-3 py-2.5 text-right text-slate-500">{pctEst}%</td>
                                      <td className="px-3 py-2.5 text-right font-medium text-green-600">{fmtNum(d.engagement)}</td>
                                      <td className="px-3 py-2.5">
                                        <div className="flex items-center gap-1.5">
                                          <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                            <div className="h-full rounded-full transition-all duration-500" style={{ width: `${Math.min(100, taux)}%`, backgroundColor: taux >= 50 ? '#16a34a' : taux >= 25 ? '#d97706' : '#dc2626' }} />
                                          </div>
                                          <span className={`font-bold w-8 text-right text-[10px] ${taux >= 50 ? 'text-green-600' : taux >= 25 ? 'text-amber-600' : 'text-red-600'}`}>{taux}%</span>
                                        </div>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                              <tfoot>
                                <tr className="bg-slate-50 font-semibold">
                                  <td className="px-4 py-2.5 text-slate-800">Total</td>
                                  <td className="px-3 py-2.5 text-center text-slate-800">{totalCount}</td>
                                  <td className="px-3 py-2.5 text-center text-slate-500">100%</td>
                                  <td className="px-3 py-2.5 text-right text-blue-700">{fmtNum(totalCP)}</td>
                                  <td className="px-3 py-2.5 text-right text-indigo-700">{fmtNum(totalCE)}</td>
                                  <td className="px-3 py-2.5 text-right text-amber-700">{fmtNum(totalEst)}</td>
                                  <td className="px-3 py-2.5 text-right text-slate-500">100%</td>
                                  <td className="px-3 py-2.5 text-right text-green-700">{fmtNum(totalEng)}</td>
                                  <td className="px-3 py-2.5">
                                    <div className="flex items-center gap-1.5">
                                      <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                        <div className="h-full rounded-full" style={{ width: `${Math.min(100, globalTaux)}%`, backgroundColor: globalTaux >= 50 ? '#16a34a' : globalTaux >= 25 ? '#d97706' : '#dc2626' }} />
                                      </div>
                                      <span className="font-bold w-8 text-right text-[10px]">{globalTaux}%</span>
                                    </div>
                                  </td>
                                </tr>
                              </tfoot>
                            </table>
                          </div>
                        </div>
                      );
                    });
                  })()}

                  {/* Auto-generated Summary */}
                  <div className="print:no-break bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
                    <div className="flex items-center gap-2 mb-3">
                      <FileText className="w-4 h-4 text-slate-500" />
                      <h3 className="text-sm font-bold text-slate-800">Synthèse Automatique</h3>
                    </div>
                    {(() => {
                      const engages = filtered.filter(p => p.situationAvancement === 'Engagé');
                      const juges = filtered.filter(p => p.situationAvancement === 'Jugé');
                      const enCoursJ = filtered.filter(p => p.situationAvancement === 'En cours de jugement');
                      const infructueux = filtered.filter(p => p.situationAvancement === 'Infructueux');
                      const annules = filtered.filter(p => p.situationAvancement === 'Annulé');
                      const engCP = filtered.reduce((s,p) => s + (p.engagementCP||0), 0);
                      const engCE = filtered.reduce((s,p) => s + (p.engagementCE||0), 0);
                      const tauxEngGlobal = filteredKpis.totalEstimation > 0 ? Math.round(filteredKpis.totalEngagement / filteredKpis.totalEstimation * 100) : 0;
                      const tauxEngCP = filteredKpis.totalCP > 0 ? Math.round(engCP / filteredKpis.totalCP * 100) : 0;
                      const tauxEngCE = filteredKpis.totalCE > 0 ? Math.round(engCE / filteredKpis.totalCE * 100) : 0;
                      const resteAEngager = filteredKpis.totalEstimation - filteredKpis.totalEngagement;
                      return (
                        <div className="space-y-3 text-xs text-slate-600 leading-relaxed">
                          <p>
                            Le PPM 2026 de l&apos;ORMVAG comprend <strong>{filteredKpis.totalProjects} AO</strong> répartis sur <strong>{entities.length} entités</strong>,
                            pour un budget total de <strong>{fmtMDH(filteredKpis.totalBudget)}</strong> (CP: {fmtMDH(filteredKpis.totalCP)} + CE: {fmtMDH(filteredKpis.totalCE)}).
                            L&apos;estimation administrative globale s&apos;élève à <strong>{fmtMDH(filteredKpis.totalEstimation)}</strong>.
                          </p>
                          <p>
                            <strong>AO Ouverts ({aoOuvertCount}) :</strong> {engages.length} engagés ({fmtMDH(engages.reduce((s,p)=>s+(p.montantEngagement||0),0))}),
                            {juges.length} jugés ({fmtMDH(juges.reduce((s,p)=>s+(p.estimationAdmin||0),0))}),
                            {enCoursJ.length} en cours de jugement,
                            {infructueux.length} infructueux et {annules.length} annulés.
                            <strong> AO Restants : {aoRestantsCount}</strong> non encore lancés (PPM + DAO + À programmer).
                          </p>
                          <p>
                            <strong>Engagements :</strong> Le montant total des engagements atteint <strong>{fmtMDH(filteredKpis.totalEngagement)}</strong>,
                            soit un taux d&apos;engagement global de <strong>{tauxEngGlobal}%</strong> (Eng. CP: {fmtMDH(engCP)} soit {tauxEngCP}% du CP — Eng. CE: {fmtMDH(engCE)} soit {tauxEngCE}% du CE).
                            Le reste à engager est de <strong>{fmtMDH(resteAEngager)}</strong> ({filteredKpis.totalEstimation > 0 ? Math.round(resteAEngager/filteredKpis.totalEstimation*100) : 0}% de l&apos;estimation).
                          </p>
                          <p>
                            <strong>Avancement :</strong> {filtered.filter(p => p.dateJugement).length} AO ont fait l&apos;objet d&apos;un jugement,
                            {filtered.filter(p => p.attributaire).length} ont un attributaire désigné,
                            {filtered.filter(p => p.numMarche).length} ont un marché conséquent.
                            {totalAlertCount > 0 && ` ${totalAlertCount} point(s) d'attention nécessitent un suivi.`}
                            {tauxEngGlobal >= 50
                              ? ' Le taux d\'engagement est satisfaisant, supérieur à 50%.'
                              : tauxEngGlobal >= 25
                              ? ' Le taux d\'engagement est moyen, des actions d\'accélération sont recommandées.'
                              : ' Le taux d\'engagement est faible, des mesures correctives urgentes sont nécessaires.'
                            }
                          </p>
                        </div>
                      );
                    })()}
                  </div>

                  {actionBar}
                </div>
              )}

              {/* ════════════════════════════════════════════════════
                  🏢 PAR ENTITÉ
              ════════════════════════════════════════════════════ */}
              {reportType === 'entite' && (
                <div className="space-y-6">
                  {/* Header */}
                  <div className="print:no-break bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="bg-gradient-to-r from-green-700 to-emerald-800 px-6 py-5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-4">
                          <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-sm flex items-center justify-center">
                            <Building2 className="w-6 h-6 text-white" />
                          </div>
                          <div>
                            <h2 className="text-lg font-bold text-white">Rapport par Entité</h2>
                            <p className="text-xs text-green-200">Répartition détaillée des AO par entité — PPM 2026</p>
                          </div>
                        </div>
                        <div className="text-right text-xs text-green-200">
                          <p>{entities.length} entités</p>
                          <p>{filtered.length} AO</p>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Entity Detail Table */}
                  <div className="print:no-break bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="px-6 py-4 border-b border-slate-100">
                      <h3 className="text-sm font-bold text-slate-800">Détail par Entité</h3>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-100">
                            <th className="px-4 py-2.5 text-left font-semibold text-slate-600">Entité</th>
                            <th className="px-4 py-2.5 text-center font-semibold text-slate-600">Nb Projets</th>
                            <th className="px-4 py-2.5 text-right font-semibold text-slate-600">Estimation (MDH)</th>
                            <th className="px-4 py-2.5 text-right font-semibold text-slate-600">Engagement (MDH)</th>
                            <th className="px-4 py-2.5 text-right font-semibold text-slate-600">Montant extrait (DH)</th>
                            <th className="px-4 py-2.5 text-center font-semibold text-slate-600">Taux Engagement</th>
                          </tr>
                        </thead>
                        <tbody>
                          {Object.entries(filteredEntityBudget).sort(([,a],[,b]) => b.estimation - a.estimation).map(([name, d]) => {
                            const rate = d.estimation > 0 ? Math.round((d.engagement / d.estimation) * 100) : 0;
                            const entityProjects = filtered.filter(p => p.entite === name);
                            const isExpanded = expandedReportEntity === name;
                            return (
                              <Fragment key={name}>
                                <tr className={`border-b border-slate-50 hover:bg-slate-50/50 transition-colors cursor-pointer ${isExpanded ? 'bg-green-50/30' : ''}`} onClick={() => setExpandedReportEntity(isExpanded ? null : name)}>
                                  <td className="px-4 py-2.5">
                                    <div className="flex items-center gap-2">
                                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: entityColorMap[name] }} />
                                      <span className="font-semibold text-slate-700">{name}</span>
                                      <span className="print:hidden">{isExpanded ? <ChevronUp className="w-3 h-3 text-slate-400" /> : <ChevronDown className="w-3 h-3 text-slate-400" />}</span>
                                    </div>
                                  </td>
                                  <td className="px-4 py-2.5 text-center font-semibold text-slate-800">{d.count}</td>
                                  <td className="px-4 py-2.5 text-right font-medium text-blue-600">{fmtNum(d.estimation)}</td>
                                  <td className="px-4 py-2.5 text-right font-medium text-green-600">{fmtNum(d.engagement)}</td>
                                  <td className="px-4 py-2.5 text-right font-semibold text-amber-700">{fmtNum(d.montantExtrait)}</td>
                                  <td className="px-4 py-2.5">
                                    <div className="flex items-center gap-2">
                                      <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                                        <div className="h-full rounded-full transition-all duration-500" style={{ width: `${Math.min(100, rate)}%`, backgroundColor: rate >= 50 ? '#16a34a' : rate >= 25 ? '#d97706' : '#dc2626' }} />
                                      </div>
                                      <span className={`font-bold w-8 text-right text-[10px] ${rate >= 50 ? 'text-green-600' : rate >= 25 ? 'text-amber-600' : 'text-red-600'}`}>{rate}%</span>
                                    </div>
                                  </td>
                                </tr>
                                {isExpanded && entityProjects.map(p => (
                                  <tr key={`${name}-${p.id}`} className="bg-slate-50/50 border-b border-slate-100">
                                    <td className="px-4 py-2 pl-10 text-slate-600" colSpan={2}>{p.objet.length > 60 ? p.objet.substring(0, 60) + '...' : p.objet}</td>
                                    <td className="px-4 py-2 text-right text-blue-500">{fmtNum(p.estimationAdmin || 0)}</td>
                                    <td className="px-4 py-2 text-right text-green-500">{fmtNum(p.montantEngagement || 0)}</td>
                                    <td className="px-4 py-2">
                                      <Badge className="text-[9px] h-4" style={{ backgroundColor: statusColor[p.situationAvancement] + '20', color: statusColor[p.situationAvancement], borderColor: statusColor[p.situationAvancement] + '30' }} variant="outline">
                                        {p.situationAvancement}
                                      </Badge>
                                    </td>
                                  </tr>
                                ))}
                              </Fragment>
                            );
                          })}
                        </tbody>
                        <tfoot>
                          <tr className="bg-slate-50 font-semibold">
                            <td className="px-4 py-2.5 text-slate-800">Total</td>
                            <td className="px-4 py-2.5 text-center text-slate-800">{filteredKpis.totalProjects}</td>
                            <td className="px-4 py-2.5 text-right text-blue-700">{fmtNum(filteredKpis.totalEstimation)}</td>
                            <td className="px-4 py-2.5 text-right text-green-700">{fmtNum(filteredKpis.totalEngagement)}</td>
                            <td className="px-4 py-2.5">
                              <div className="flex items-center gap-2">
                                <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                                  <div className="h-full rounded-full" style={{ width: `${Math.min(100, engRate)}%`, backgroundColor: engRate >= 50 ? '#16a34a' : engRate >= 25 ? '#d97706' : '#dc2626' }} />
                                </div>
                                <span className="font-bold w-8 text-right text-[10px]">{engRate}%</span>
                              </div>
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>

                  {/* Entity Comparison Chart */}
                  <div className="print:no-break bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
                    <h3 className="text-sm font-bold text-slate-800 mb-4">Comparaison Estimation vs Engagement par Entité</h3>
                    <ResponsiveContainer width="100%" height={350}>
                      <BarChart data={entityData} margin={{ top: 10, right: 20, left: 10, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                        <XAxis dataKey="name" tick={{ fontSize: 10 }} angle={-20} textAnchor="end" height={60} />
                        <YAxis tick={{ fontSize: 10 }} tickFormatter={(v: number) => fmtMDH(v)} />
                        <Tooltip formatter={(v: number) => fmtMDH(v)} contentStyle={{ fontSize: 11, borderRadius: 10 }} />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        <Bar dataKey="estimation" name="Estimation" fill="#3b82f6" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="engagement" name="Engagement" fill="#16a34a" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  {actionBar}
                </div>
              )}

              {/* ════════════════════════════════════════════════════
                  📋 PAR STATUT / ÉTAPE
              ════════════════════════════════════════════════════ */}
              {reportType === 'statut' && (
                <div className="space-y-6">
                  {/* Header */}
                  <div className="print:no-break bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="bg-gradient-to-r from-amber-600 to-amber-700 px-6 py-5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-4">
                          <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-sm flex items-center justify-center">
                            <ClipboardList className="w-6 h-6 text-white" />
                          </div>
                          <div>
                            <h2 className="text-lg font-bold text-white">Rapport par Statut / Étape</h2>
                            <p className="text-xs text-amber-200">Pipeline d&apos;avancement des AO — PPM 2026</p>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Pipeline Visualization */}
                    <div className="p-6">
                      <div className="flex items-center gap-0 overflow-x-auto pb-2">
                        {PIPELINE_ORDER.map((step, i) => {
                          const mappedStatus = PIPELINE_STATUS_MAP[step];
                          const count = mappedStatus === '__computed__' ? ouvertProjects.length : (filteredStatusCount[mappedStatus] || 0);
                          const color = statusColor[mappedStatus === '__computed__' ? 'Ouvert' : mappedStatus] || '#6b7280';
                          return (
                            <div key={step} className="flex items-center shrink-0">
                              <div className="flex flex-col items-center min-w-[100px]">
                                <div className="w-14 h-14 rounded-full flex items-center justify-center text-white font-bold text-lg shadow-md" style={{ backgroundColor: color }}>
                                  {count}
                                </div>
                                <p className="text-[9px] font-medium text-slate-600 text-center mt-1.5 leading-tight max-w-[100px]">{step}</p>
                              </div>
                              {i < PIPELINE_ORDER.length - 1 && (
                                <div className="w-8 h-0.5 bg-slate-200 mx-1 shrink-0" />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Status Detail Table */}
                  <div className="print:no-break bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="px-6 py-4 border-b border-slate-100">
                      <h3 className="text-sm font-bold text-slate-800">Détail par Statut</h3>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-100">
                            <th className="px-4 py-2.5 text-left font-semibold text-slate-600">Statut</th>
                            <th className="px-4 py-2.5 text-center font-semibold text-slate-600">Nb Projets</th>
                            <th className="px-4 py-2.5 text-right font-semibold text-slate-600">Estimation (MDH)</th>
                            <th className="px-4 py-2.5 text-right font-semibold text-slate-600">Engagement (MDH)</th>
                            <th className="px-4 py-2.5 text-right font-semibold text-slate-600">Montant extrait (DH)</th>
                            <th className="px-4 py-2.5 text-center font-semibold text-slate-600">Taux Engag.</th>
                            <th className="px-4 py-2.5 w-[140px] font-semibold text-slate-600 text-center">Répartition</th>
                          </tr>
                        </thead>
                        <tbody>
                          {statuses.map(s => {
                            const count = filteredStatusCount[s] || 0;
                            const est = filteredStatusBudget[s]?.estimation || 0;
                            const eng = filteredStatusBudget[s]?.engagement || 0;
                            const sRate = est > 0 ? Math.round((eng / est) * 100) : 0;
                            const pct = filteredKpis.totalProjects > 0 ? (count / filteredKpis.totalProjects * 100) : 0;
                            return (
                              <tr key={s} className="border-b border-slate-50 hover:bg-slate-50/50 transition-colors">
                                <td className="px-4 py-2.5">
                                  <div className="flex items-center gap-2">
                                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: statusColor[s] }} />
                                    <span className="font-semibold text-slate-700">{s}</span>
                                  </div>
                                </td>
                                <td className="px-4 py-2.5 text-center font-semibold text-slate-800">{count}</td>
                                <td className="px-4 py-2.5 text-right font-medium text-blue-600">{fmtNum(est)}</td>
                                <td className="px-4 py-2.5 text-right font-medium text-green-600">{fmtNum(eng)}</td>
                                <td className="px-4 py-2.5 text-right font-semibold text-amber-700">{fmtNum(filteredStatusBudget[s]?.montantExtrait || 0)}</td>
                                <td className="px-4 py-2.5 text-center">
                                  <span className={`font-bold ${sRate >= 50 ? 'text-green-600' : sRate >= 25 ? 'text-amber-600' : 'text-red-600'}`}>{sRate}%</span>
                                </td>
                                <td className="px-4 py-2.5">
                                  <div className="flex items-center gap-2">
                                    <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                                      <div className="h-full rounded-full" style={{ width: `${Math.min(100, pct * 2)}%`, backgroundColor: statusColor[s] }} />
                                    </div>
                                    <span className="text-[10px] text-slate-500 w-8 text-right">{pct.toFixed(0)}%</span>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Status Distribution Pie Chart */}
                  <div className="print:no-break bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
                    <h3 className="text-sm font-bold text-slate-800 mb-4">Distribution des Statuts</h3>
                    <ResponsiveContainer width="100%" height={350}>
                      <PieChart>
                        <Pie data={statusData} cx="50%" cy="50%" innerRadius={60} outerRadius={110} paddingAngle={3} dataKey="value" nameKey="name" label={({ name, percent }: { name: string; percent: number }) => `${name}: ${(percent * 100).toFixed(0)}%`}>
                          {statusData.map((entry, i) => (
                            <Cell key={i} fill={statusColor[entry.name] || CHART_COLORS[i % CHART_COLORS.length]} />
                          ))}
                        </Pie>
                        <Tooltip formatter={(v: number) => [`${v} AO`, '']} contentStyle={{ fontSize: 11, borderRadius: 10 }} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>

                  {actionBar}
                </div>
              )}

              {/* ════════════════════════════════════════════════════
                  ⚠️ ALERTES
              ════════════════════════════════════════════════════ */}
              {/* ════════════════════════════════════════════════════
                  ⏱️ ANALYSE DES DÉLAIS
              ════════════════════════════════════════════════════ */}
              {reportType === 'delais' && (() => {
                const validOJ = filtered.filter(p => p.dateOuverture && p.dateJugement && new Date(p.dateOuverture) < new Date(p.dateJugement));
                const validJE = filtered.filter(p => p.dateJugement && p.dateEngagement && new Date(p.dateJugement) < new Date(p.dateEngagement));
                const validOE = filtered.filter(p => p.dateOuverture && p.dateEngagement && new Date(p.dateOuverture) < new Date(p.dateEngagement));
                const avgOJ = validOJ.length > 0 ? Math.round(validOJ.reduce((s,p) => s + (new Date(p.dateJugement!).getTime() - new Date(p.dateOuverture!).getTime()) / 86400000, 0) / validOJ.length) : 0;
                const avgJE = validJE.length > 0 ? Math.round(validJE.reduce((s,p) => s + (new Date(p.dateEngagement!).getTime() - new Date(p.dateJugement!).getTime()) / 86400000, 0) / validJE.length) : 0;
                const avgOE = validOE.length > 0 ? Math.round(validOE.reduce((s,p) => s + (new Date(p.dateEngagement!).getTime() - new Date(p.dateOuverture!).getTime()) / 86400000, 0) / validOE.length) : 0;
                const maxOJ = validOJ.length > 0 ? Math.max(...validOJ.map(p => Math.round((new Date(p.dateJugement!).getTime() - new Date(p.dateOuverture!).getTime()) / 86400000))) : 0;
                const maxJE = validJE.length > 0 ? Math.max(...validJE.map(p => Math.round((new Date(p.dateEngagement!).getTime() - new Date(p.dateJugement!).getTime()) / 86400000))) : 0;
                const maxOE = validOE.length > 0 ? Math.max(...validOE.map(p => Math.round((new Date(p.dateEngagement!).getTime() - new Date(p.dateOuverture!).getTime()) / 86400000))) : 0;

                return (
                <div className="space-y-6">
                  <div className="print:no-break bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="bg-gradient-to-r from-indigo-700 to-violet-700 px-6 py-5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-4">
                          <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-sm flex items-center justify-center"><Scale className="w-6 h-6 text-white" /></div>
                          <div>
                            <h2 className="text-lg font-bold text-white">Analyse des Délais</h2>
                            <p className="text-xs text-indigo-200">Délais moyens: Ouverture→Jugement, Jugement→Engagement — PPM 2026</p>
                          </div>
                        </div>
                      </div>
                    </div>
                    <div className="p-6">
                      <div className="grid grid-cols-3 gap-4">
                        <div className="bg-blue-50 rounded-xl p-5 border border-blue-100 text-center">
                          <Scale className="w-6 h-6 text-blue-500 mx-auto mb-2" />
                          <p className="text-[10px] font-medium text-blue-600 uppercase">Ouv. → Jugé</p>
                          <p className="text-2xl font-bold text-slate-900">{avgOJ} <span className="text-sm font-normal text-slate-500">jours</span></p>
                          <p className="text-[10px] text-slate-400 mt-1">Max: {maxOJ}j · {validOJ.length} AO</p>
                        </div>
                        <div className="bg-amber-50 rounded-xl p-5 border border-amber-100 text-center">
                          <Gavel className="w-6 h-6 text-amber-500 mx-auto mb-2" />
                          <p className="text-[10px] font-medium text-amber-600 uppercase">Jugé → Engagé</p>
                          <p className="text-2xl font-bold text-slate-900">{avgJE} <span className="text-sm font-normal text-slate-500">jours</span></p>
                          <p className="text-[10px] text-slate-400 mt-1">Max: {maxJE}j · {validJE.length} AO</p>
                        </div>
                        <div className="bg-indigo-50 rounded-xl p-5 border border-indigo-100 text-center">
                          <Clock className="w-6 h-6 text-indigo-500 mx-auto mb-2" />
                          <p className="text-[10px] font-medium text-indigo-600 uppercase">Ouv. → Engagé</p>
                          <p className="text-2xl font-bold text-slate-900">{avgOE} <span className="text-sm font-normal text-slate-500">jours</span></p>
                          <p className="text-[10px] text-slate-400 mt-1">Max: {maxOE}j · {validOE.length} AO</p>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Délais detail table */}
                  <div className="print:no-break bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="px-6 py-4 border-b border-slate-100">
                      <h3 className="text-sm font-bold text-slate-800">Détail des délais par AO</h3>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-100">
                            <th className="px-3 py-2.5 text-left font-semibold text-slate-600">N° AO</th>
                            <th className="px-3 py-2.5 text-left font-semibold text-slate-600">Objet</th>
                            <th className="px-3 py-2.5 text-left font-semibold text-slate-600">Entité</th>
                            <th className="px-3 py-2.5 text-right font-semibold text-slate-600">Montant extrait</th>
                            <th className="px-3 py-2.5 text-center font-semibold text-slate-600">Ouv.→Jugé</th>
                            <th className="px-3 py-2.5 text-center font-semibold text-slate-600">Jugé→Eng.</th>
                            <th className="px-3 py-2.5 text-center font-semibold text-slate-600">Ouv.→Eng.</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filtered.filter(p => p.dateOuverture || p.dateJugement || p.dateEngagement).map(p => {
                            const dOJ = (p.dateOuverture && p.dateJugement && new Date(p.dateOuverture) < new Date(p.dateJugement)) ? Math.round((new Date(p.dateJugement!).getTime() - new Date(p.dateOuverture!).getTime()) / 86400000) : null;
                            const dJE = (p.dateJugement && p.dateEngagement && new Date(p.dateJugement) < new Date(p.dateEngagement)) ? Math.round((new Date(p.dateEngagement!).getTime() - new Date(p.dateJugement!).getTime()) / 86400000) : null;
                            const dOE = (p.dateOuverture && p.dateEngagement && new Date(p.dateOuverture) < new Date(p.dateEngagement)) ? Math.round((new Date(p.dateEngagement!).getTime() - new Date(p.dateOuverture!).getTime()) / 86400000) : null;
                            return (
                              <tr key={p.id} className="border-b border-slate-50 hover:bg-slate-50/50">
                                <td className="px-3 py-2 font-semibold text-indigo-600">{p.numAO ?? p.id}</td>
                                <td className="px-3 py-2 text-slate-700 max-w-[250px]">{p.objet}</td>
                                <td className="px-3 py-2 text-slate-600">{p.entite}</td>
                                <td className="px-3 py-2 text-right font-semibold text-amber-700 whitespace-nowrap">{p.montantExtrait ? fmtM(p.montantExtrait) : '—'}</td>
                                <td className={`px-3 py-2 text-center font-bold ${dOJ != null ? (dOJ > 90 ? 'text-red-600' : dOJ > 60 ? 'text-amber-600' : 'text-green-600') : 'text-slate-300'}`}>{dOJ ?? '—'}</td>
                                <td className={`px-3 py-2 text-center font-bold ${dJE != null ? (dJE > 60 ? 'text-red-600' : dJE > 30 ? 'text-amber-600' : 'text-green-600') : 'text-slate-300'}`}>{dJE ?? '—'}</td>
                                <td className={`px-3 py-2 text-center font-bold ${dOE != null ? (dOE > 120 ? 'text-red-600' : dOE > 90 ? 'text-amber-600' : 'text-green-600') : 'text-slate-300'}`}>{dOE ?? '—'}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                  {actionBar}
                </div>
                );
              })()}

              {/* ════════════════════════════════════════════════════
                  📋 FICHES AO (Rapport imprimable)
              ════════════════════════════════════════════════════ */}
              {reportType === 'fiches' && (() => {
                const fmtDate = (d: string | null) => d && d !== 'null' && !isNaN(new Date(d).getTime()) ? new Date(d!).toLocaleDateString('fr-FR') : '—';
                const fmtMDH2 = (v: number | null | undefined) => v != null ? `${(v / 1_000_000).toFixed(2)} MDH` : '—';
                const fmtPct2 = (v: number | null | undefined) => v != null && v > 0 ? `${v.toFixed(1)}%` : '—';
                const daysBetween = (a: string | null, b: string | null) => {
                  if (!a || !b || a === 'null' || b === 'null' || isNaN(new Date(a).getTime()) || isNaN(new Date(b).getTime())) return null;
                  if (new Date(a) >= new Date(b)) return null;
                  return Math.round((new Date(b).getTime() - new Date(a).getTime()) / 86400000);
                };
                const getSoums = (p: PPMProject) => {
                  if (!soumissionnaireData?.projets) return { nb: 0, noms: [] as string[] };
                  for (const key of [`${p.numAO ?? p.id}/${p.entite}`, `${p.id}/${p.entite}`]) {
                    const found = soumissionnaireData.projets[key];
                    if (found) return { nb: found.nbSoumissionnairesUniques || [...new Set(found.soumissionnaires.filter(s => s.nom).map(s => s.nom!))].length, noms: [...new Set(found.soumissionnaires.filter(s => s.nom).map(s => s.nom!))] };
                  }
                  return { nb: 0, noms: [] as string[] };
                };
                const tauxEng = (p: PPMProject) => (p.estimationAdmin && p.estimationAdmin > 0 && p.montantEngagement && p.montantEngagement > 0) ? Math.round(p.montantEngagement / p.estimationAdmin * 100 * 10) / 10 : null;

                return (
                <div className="space-y-4">
                  <div className="print:no-break bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="bg-gradient-to-r from-violet-700 to-purple-700 px-6 py-5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-4">
                          <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-sm flex items-center justify-center"><FileSearch className="w-6 h-6 text-white" /></div>
                          <div>
                            <h2 className="text-lg font-bold text-white">Fiches Appels d&apos;Offres</h2>
                            <p className="text-xs text-violet-200">{filtered.length} fiches synthétiques — PPM 2026</p>
                          </div>
                        </div>
                        <Button onClick={() => window.print()} size="sm" className="no-print bg-white/20 hover:bg-white/30 text-white border-white/30 text-xs gap-1.5"><Printer className="w-3.5 h-3.5" />Imprimer</Button>
                      </div>
                    </div>
                  </div>

                  {filtered.map(p => {
                    const soum = getSoums(p);
                    const dOJ = daysBetween(p.dateOuverture, p.dateJugement);
                    const dJE = daysBetween(p.dateJugement, p.dateEngagement);
                    const dOE = daysBetween(p.dateOuverture, p.dateEngagement);
                    const tE = tauxEng(p);
                    return (
                    <div key={p.id} className="fiche-card print:no-break bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                      <div className="fiche-header bg-slate-50 px-5 py-3 border-b border-slate-200 flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center text-white font-bold">{p.id}</div>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-mono font-semibold text-indigo-600">AO N° {p.numAO ?? p.id}</span>
                              <span className="text-xs text-slate-500 bg-white px-2 py-0.5 rounded border border-slate-200">{p.situationAvancement}</span>
                              <span className="text-xs text-slate-400">{p.entite}</span>
                            </div>
                            <p className="text-xs text-slate-700 mt-0.5">{p.objet}</p>
                          </div>
                        </div>
                        {tE != null && <span className={`text-xs font-bold ${tE > 100 ? 'text-red-600' : 'text-green-600'}`}>Taux Eng.: {fmtPct2(tE)}</span>}
                      </div>
                      <div className="grid grid-cols-3 gap-0 text-xs">
                        <div className="p-4 border-r border-b border-slate-100">
                          <div className="text-[10px] font-bold text-indigo-600 uppercase mb-2">Informations</div>
                          <div className="space-y-1.5">
                            <div className="flex justify-between"><span className="text-slate-500">Type</span><span className="font-medium">{p.typeBudget || '—'}</span></div>
                            <div className="flex justify-between"><span className="text-slate-500">Nature</span><span className="font-medium">{p.natureBudget || '—'}</span></div>
                            <div className="flex justify-between"><span className="text-slate-500">Source</span><span className="font-medium">{p.sourceFinancement || '—'}</span></div>
                            <div className="flex justify-between"><span className="text-slate-500">Programme</span><span className="font-medium">{p.programme || '—'}</span></div>
                            <div className="flex justify-between"><span className="text-slate-500">Projet</span><span className="font-medium">{p.projet || '—'}</span></div>
                            <div className="flex justify-between"><span className="text-slate-500">Délais exéc.</span><span className="font-medium">{p.delaisExecution || '—'}</span></div>
                          </div>
                        </div>
                        <div className="p-4 border-r border-b border-slate-100">
                          <div className="text-[10px] font-bold text-green-600 uppercase mb-2">Budget & Montants</div>
                          <div className="space-y-1.5">
                            <div className="flex justify-between"><span className="text-slate-500">CP</span><span className="font-medium">{fmtMDH2(p.cp)}</span></div>
                            <div className="flex justify-between"><span className="text-slate-500">CE</span><span className="font-medium">{fmtMDH2(p.ce)}</span></div>
                            <div className="flex justify-between"><span className="text-slate-500">Estimation</span><span className="font-semibold text-blue-700">{fmtMDH2(p.estimationAdmin)}</span></div>
                            <div className="flex justify-between"><span className="text-slate-500">Montant Extrait</span><span className="font-medium">{fmtMDH2(p.montantExtrait)}</span></div>
                            <div className="flex justify-between"><span className="text-slate-500">Engagement</span><span className="font-semibold text-green-700">{fmtMDH2(p.montantEngagement)}</span></div>
                            <div className="flex justify-between"><span className="text-slate-500">Eng. CP / CE</span><span className="font-medium">{fmtMDH2(p.engagementCP)} / {fmtMDH2(p.engagementCE)}</span></div>
                          </div>
                        </div>
                        <div className="p-4 border-b border-slate-100">
                          <div className="text-[10px] font-bold text-amber-600 uppercase mb-2">Jugement & Marché</div>
                          <div className="space-y-1.5">
                            <div className="flex justify-between"><span className="text-slate-500">Ouv. Plis</span><span className="font-medium">{fmtDate(p.dateOuverture)}</span></div>
                            <div className="flex justify-between"><span className="text-slate-500">Jugement</span><span className="font-medium">{fmtDate(p.dateJugement)}</span></div>
                            <div className="flex justify-between"><span className="text-slate-500">Ouv→Jugé</span><span className="font-bold text-indigo-600">{dOJ ?? '—'}{dOJ ? 'j' : ''}</span></div>
                            <div className="flex justify-between"><span className="text-slate-500">Attributaire</span><span className="font-medium text-green-700">{p.attributaire || '—'}</span></div>
                            <div className="flex justify-between"><span className="text-slate-500">N° Marché</span><span className="font-medium">{p.numMarche || '—'}</span></div>
                            <div className="flex justify-between"><span className="text-slate-500">Date Eng.</span><span className="font-medium">{fmtDate(p.dateEngagement)}</span></div>
                            <div className="flex justify-between"><span className="text-slate-500">Jugé→Eng.</span><span className="font-bold text-indigo-600">{dJE ?? '—'}{dJE ? 'j' : ''}</span></div>
                            <div className="flex justify-between"><span className="text-slate-500">Ouv→Eng.</span><span className="font-bold text-indigo-600">{dOE ?? '—'}{dOE ? 'j' : ''}</span></div>
                          </div>
                        </div>
                      </div>
                      {soum.nb > 0 && (
                        <div className="px-4 py-2.5 border-t border-slate-100 bg-sky-50/30">
                          <div className="text-[10px] font-bold text-sky-600 uppercase mb-1">Soumissionnaires ({soum.nb})</div>
                          <p className="text-xs text-slate-700">{soum.noms.join(' • ')}</p>
                        </div>
                      )}
                    </div>
                    );
                  })}
                  {actionBar}
                </div>
                );
              })()}

              {reportType === 'alertes' && (
                <div className="space-y-6">
                  {/* Header */}
                  <div className="print:no-break bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="bg-gradient-to-r from-red-600 to-red-700 px-6 py-5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-4">
                          <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-sm flex items-center justify-center">
                            <AlertTriangle className="w-6 h-6 text-white" />
                          </div>
                          <div>
                            <h2 className="text-lg font-bold text-white">Rapport d&apos;Alertes</h2>
                            <p className="text-xs text-red-200">Points d&apos;attention nécessitant un suivi — PPM 2026</p>
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="flex items-center gap-2">
                            <span className="text-3xl font-bold text-white">{totalAlertCount}</span>
                            <span className="text-xs text-red-200">alertes<br/>actives</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Alert Summary Cards */}
                    <div className="p-6">
                      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                        {alertCats.filter(a => a.count > 0).slice(0, 4).map(cat => (
                          <div key={cat.key} className="rounded-xl border p-3" style={{ borderColor: cat.color + '30', backgroundColor: cat.color + '08' }}>
                            <div className="flex items-center gap-2 mb-1">
                              <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: cat.color }} />
                              <span className="text-[10px] font-medium text-slate-600">{cat.label}</span>
                            </div>
                            <p className="text-xl font-bold" style={{ color: cat.color }}>{cat.count}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Alert Detail Table */}
                  <div className="print:no-break bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="px-6 py-4 border-b border-slate-100">
                      <h3 className="text-sm font-bold text-slate-800">Détail des Alertes</h3>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-100">
                            <th className="px-4 py-2.5 text-left font-semibold text-slate-600">Catégorie</th>
                            <th className="px-4 py-2.5 text-center font-semibold text-slate-600">Nombre</th>
                            <th className="px-4 py-2.5 text-center font-semibold text-slate-600">Sévérité</th>
                            <th className="px-4 py-2.5 w-[200px] font-semibold text-slate-600">Proportion</th>
                          </tr>
                        </thead>
                        <tbody>
                          {alertCats.map(cat => (
                            <tr key={cat.key} className="border-b border-slate-50 hover:bg-slate-50/50 transition-colors">
                              <td className="px-4 py-2.5">
                                <div className="flex items-center gap-2">
                                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: cat.color }} />
                                  <span className="font-medium text-slate-700">{cat.label}</span>
                                </div>
                              </td>
                              <td className="px-4 py-2.5 text-center">
                                <span className="font-bold text-lg" style={{ color: cat.color }}>{cat.count}</span>
                              </td>
                              <td className="px-4 py-2.5 text-center">
                                <Badge className="text-[9px]" variant="outline" style={{ color: cat.count > 5 ? '#dc2626' : cat.count > 2 ? '#d97706' : '#16a34a', borderColor: cat.count > 5 ? '#dc262630' : cat.count > 2 ? '#d9770630' : '#16a34a30', backgroundColor: cat.count > 5 ? '#dc262608' : cat.count > 2 ? '#d9770608' : '#16a34a08' }}>
                                  {cat.count > 5 ? 'Élevée' : cat.count > 2 ? 'Moyenne' : 'Faible'}
                                </Badge>
                              </td>
                              <td className="px-4 py-2.5">
                                <div className="flex items-center gap-2">
                                  <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                                    <div className="h-full rounded-full" style={{ width: `${filteredKpis.totalProjects > 0 ? Math.min(100, (cat.count / filteredKpis.totalProjects) * 100 * 3) : 0}%`, backgroundColor: cat.color }} />
                                  </div>
                                  <span className="text-[10px] text-slate-500 w-10 text-right">{filteredKpis.totalProjects > 0 ? (cat.count / filteredKpis.totalProjects * 100).toFixed(1) : '0.0'}%</span>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Link to Alertes tab */}
                  <div className="print:hidden flex justify-center">
                    <Button onClick={() => setSidebarTab('alerts')} className="h-10 text-sm gap-2 bg-gradient-to-r from-red-600 to-red-700 hover:from-red-700 hover:to-red-800 shadow-lg shadow-red-500/20 px-8">
                      <AlertTriangle className="w-4 h-4" />Voir les Alertes Détaillées
                    </Button>
                  </div>

                  {actionBar}
                </div>
              )}

              {/* ════════════════════════════════════════════════════
                  💰 SUIVI FINANCIER
              ════════════════════════════════════════════════════ */}
              {reportType === 'financier' && (() => {
                const totalReste = filteredKpis.totalEstimation - filteredKpis.totalEngagement;
                const top5Engagements = [...filtered].filter(p => p.montantEngagement && p.montantEngagement > 0).sort((a, b) => (b.montantEngagement || 0) - (a.montantEngagement || 0)).slice(0, 5);
                const top5Unengaged = [...filtered].filter(p => p.situationAvancement === 'Jugé' && (!p.montantEngagement || p.montantEngagement === 0)).sort((a, b) => (b.estimationAdmin || 0) - (a.estimationAdmin || 0)).slice(0, 5);

                return (
                <div className="space-y-6">
                  {/* Header */}
                  <div className="print:no-break bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="bg-gradient-to-r from-cyan-700 to-teal-700 px-6 py-5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-4">
                          <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-sm flex items-center justify-center">
                            <Wallet className="w-6 h-6 text-white" />
                          </div>
                          <div>
                            <h2 className="text-lg font-bold text-white">Suivi Financier</h2>
                            <p className="text-xs text-cyan-200">Tableau de bord financier — PPM 2026</p>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Financial Comparison Cards */}
                    <div className="p-6">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div className="bg-gradient-to-br from-violet-50 to-violet-100/50 rounded-xl p-5 border border-violet-100 text-center">
                          <DollarSign className="w-6 h-6 text-violet-500 mx-auto mb-2" />
                          <p className="text-[10px] font-medium text-violet-600 uppercase tracking-wide">Budget (CP+CE)</p>
                          <p className="text-xl font-bold text-slate-900 mt-1">{fmtMDH(filteredKpis.totalBudget)}</p>
                          <p className="text-[10px] text-slate-400 mt-1">CP: {fmtMDH(filteredKpis.totalCP)} · CE: {fmtMDH(filteredKpis.totalCE)}</p>
                        </div>
                        <div className="bg-gradient-to-br from-amber-50 to-amber-100/50 rounded-xl p-5 border border-amber-100 text-center">
                          <TrendingUp className="w-6 h-6 text-amber-500 mx-auto mb-2" />
                          <p className="text-[10px] font-medium text-amber-600 uppercase tracking-wide">Estimation Admin.</p>
                          <p className="text-xl font-bold text-slate-900 mt-1">{fmtMDH(filteredKpis.totalEstimation)}</p>
                          <p className="text-[10px] text-slate-400 mt-1">Total des estimations</p>
                        </div>
                        <div className="bg-gradient-to-br from-green-50 to-green-100/50 rounded-xl p-5 border border-green-100 text-center">
                          <CheckCircle2 className="w-6 h-6 text-green-500 mx-auto mb-2" />
                          <p className="text-[10px] font-medium text-green-600 uppercase tracking-wide">Engagement</p>
                          <p className="text-xl font-bold text-slate-900 mt-1">{fmtMDH(filteredKpis.totalEngagement)}</p>
                          <p className="text-[10px] text-slate-400 mt-1">Reste à engager: {fmtMDH(totalReste)}</p>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Entity Financial Breakdown Table */}
                  <div className="print:no-break bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="px-6 py-4 border-b border-slate-100">
                      <h3 className="text-sm font-bold text-slate-800">Ventilation Financière par Entité</h3>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-100">
                            <th className="px-3 py-2.5 text-left font-semibold text-slate-600">Entité</th>
                            <th className="px-3 py-2.5 text-right font-semibold text-slate-600">Budget CP</th>
                            <th className="px-3 py-2.5 text-right font-semibold text-slate-600">Budget CE</th>
                            <th className="px-3 py-2.5 text-right font-semibold text-slate-600">Estimation</th>
                            <th className="px-3 py-2.5 text-right font-semibold text-slate-600">Engagement</th>
                            <th className="px-3 py-2.5 text-right font-semibold text-slate-600">Montant extrait</th>
                            <th className="px-3 py-2.5 text-center font-semibold text-slate-600">Taux</th>
                            <th className="px-3 py-2.5 text-right font-semibold text-slate-600">Reste à engager</th>
                          </tr>
                        </thead>
                        <tbody>
                          {Object.entries(filteredEntityBudget).sort(([,a],[,b]) => b.estimation - a.estimation).map(([name, d]) => {
                            const rate = d.estimation > 0 ? Math.round((d.engagement / d.estimation) * 100) : 0;
                            const reste = d.estimation - d.engagement;
                            return (
                              <tr key={name} className="border-b border-slate-50 hover:bg-slate-50/50 transition-colors">
                                <td className="px-3 py-2.5">
                                  <div className="flex items-center gap-2">
                                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: entityColorMap[name] }} />
                                    <span className="font-semibold text-slate-700">{name}</span>
                                  </div>
                                </td>
                                <td className="px-3 py-2.5 text-right text-slate-600">{fmtNum(d.cp)}</td>
                                <td className="px-3 py-2.5 text-right text-slate-600">{fmtNum(d.ce)}</td>
                                <td className="px-3 py-2.5 text-right font-medium text-blue-600">{fmtNum(d.estimation)}</td>
                                <td className="px-3 py-2.5 text-right font-medium text-green-600">{fmtNum(d.engagement)}</td>
                                <td className="px-3 py-2.5 text-right font-semibold text-amber-700">{fmtNum(d.montantExtrait)}</td>
                                <td className="px-3 py-2.5 text-center">
                                  <div className="flex items-center justify-center gap-1.5">
                                    <div className="w-12 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                      <div className="h-full rounded-full" style={{ width: `${Math.min(100, rate)}%`, backgroundColor: rate >= 50 ? '#16a34a' : rate >= 25 ? '#d97706' : '#dc2626' }} />
                                    </div>
                                    <span className={`font-bold text-[10px] ${rate >= 50 ? 'text-green-600' : rate >= 25 ? 'text-amber-600' : 'text-red-600'}`}>{rate}%</span>
                                  </div>
                                </td>
                                <td className="px-3 py-2.5 text-right font-medium text-red-600">{fmtNum(reste)}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                        <tfoot>
                          <tr className="bg-slate-50 font-semibold">
                            <td className="px-3 py-2.5 text-slate-800">Total</td>
                            <td className="px-3 py-2.5 text-right text-slate-700">{fmtNum(filteredKpis.totalCP)}</td>
                            <td className="px-3 py-2.5 text-right text-slate-700">{fmtNum(filteredKpis.totalCE)}</td>
                            <td className="px-3 py-2.5 text-right text-blue-700">{fmtNum(filteredKpis.totalEstimation)}</td>
                            <td className="px-3 py-2.5 text-right text-green-700">{fmtNum(filteredKpis.totalEngagement)}</td>
                      <td className="px-3 py-2.5 text-right text-amber-700">{fmtNum(filteredKpis.totalMontantExtrait)}</td>
                            <td className="px-3 py-2.5 text-center">
                              <span className={`font-bold text-[10px] ${engRate >= 50 ? 'text-green-600' : engRate >= 25 ? 'text-amber-600' : 'text-red-600'}`}>{engRate}%</span>
                            </td>
                            <td className="px-3 py-2.5 text-right text-red-700">{fmtNum(totalReste)}</td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>

                  {/* Top 5 Lists */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    {/* Top 5 Engagements */}
                    <div className="print:no-break bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
                      <div className="flex items-center gap-2 mb-4">
                        <TrendingUp className="w-4 h-4 text-green-500" />
                        <h3 className="text-sm font-bold text-slate-800">Top 5 Engagements</h3>
                      </div>
                      {top5Engagements.length > 0 ? (
                        <div className="space-y-3">
                          {top5Engagements.map((p, i) => (
                            <div key={p.id} className="flex items-center gap-3 p-2 rounded-lg bg-green-50/50 border border-green-100/50">
                              <span className="w-6 h-6 rounded-full bg-green-100 text-green-700 flex items-center justify-center text-[10px] font-bold shrink-0">{i + 1}</span>
                              <div className="min-w-0 flex-1">
                                <p className="text-[11px] font-medium text-slate-700 truncate">{p.objet}</p>
                                <p className="text-[9px] text-slate-400">{p.entite}</p>
                              </div>
                              <span className="text-xs font-bold text-green-600 shrink-0">{fmtMDH(p.montantEngagement || 0)}</span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-slate-400 text-center py-4">Aucun engagement enregistré</p>
                      )}
                    </div>

                    {/* Top 5 Unengaged */}
                    <div className="print:no-break bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
                      <div className="flex items-center gap-2 mb-4">
                        <AlertCircle className="w-4 h-4 text-amber-500" />
                        <h3 className="text-sm font-bold text-slate-800">Top 5 Jugés sans Engagement</h3>
                      </div>
                      {top5Unengaged.length > 0 ? (
                        <div className="space-y-3">
                          {top5Unengaged.map((p, i) => (
                            <div key={p.id} className="flex items-center gap-3 p-2 rounded-lg bg-amber-50/50 border border-amber-100/50">
                              <span className="w-6 h-6 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center text-[10px] font-bold shrink-0">{i + 1}</span>
                              <div className="min-w-0 flex-1">
                                <p className="text-[11px] font-medium text-slate-700 truncate">{p.objet}</p>
                                <p className="text-[9px] text-slate-400">{p.entite}</p>
                              </div>
                              <span className="text-xs font-bold text-amber-600 shrink-0">{fmtMDH(p.estimationAdmin || 0)}</span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-slate-400 text-center py-4">Aucun AO jugé sans engagement</p>
                      )}
                    </div>
                  </div>

                  {actionBar}
                </div>
                );
              })()}

              {/* ════════════════════════════════════════════════════
                  📅 CHRONOLOGIQUE
              ════════════════════════════════════════════════════ */}
              {reportType === 'chrono' && (() => {
                const monthlyEntries = Object.entries(filteredMonthlyTimeline).sort(([a], [b]) => a.localeCompare(b));

                return (
                <div className="space-y-6">
                  {/* Header */}
                  <div className="print:no-break bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="bg-gradient-to-r from-violet-700 to-purple-700 px-6 py-5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-4">
                          <div className="w-12 h-12 rounded-xl bg-white/10 backdrop-blur-sm flex items-center justify-center">
                            <CalendarDays className="w-6 h-6 text-white" />
                          </div>
                          <div>
                            <h2 className="text-lg font-bold text-white">Rapport Chronologique</h2>
                            <p className="text-xs text-violet-200">Timeline des ouvertures par mois — PPM 2026</p>
                          </div>
                        </div>
                        <div className="text-right text-xs text-violet-200">
                          <p>{monthlyEntries.length} mois actifs</p>
                          <p>{filtered.filter(p => isValidDate(p.dateOuverture)).length} ouvertures planifiées</p>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Monthly Table */}
                  <div className="print:no-break bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                    <div className="px-6 py-4 border-b border-slate-100">
                      <h3 className="text-sm font-bold text-slate-800">Ouvertures par Mois</h3>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="bg-slate-50 border-b border-slate-100">
                            <th className="px-4 py-2.5 text-left font-semibold text-slate-600">Mois</th>
                            <th className="px-4 py-2.5 text-center font-semibold text-slate-600">Nb AO</th>
                            <th className="px-4 py-2.5 text-right font-semibold text-slate-600">Estimation (MDH)</th>
                            <th className="px-4 py-2.5 text-right font-semibold text-slate-600">Engagement (MDH)</th>
                            <th className="px-4 py-2.5 text-right font-semibold text-slate-600">Montant extrait (DH)</th>
                            <th className="px-4 py-2.5 w-[140px] font-semibold text-slate-600 text-center">Activité</th>
                          </tr>
                        </thead>
                        <tbody>
                          {monthlyEntries.map(([month, d]) => {
                            const maxCount = Math.max(...monthlyEntries.map(([, md]) => md.count), 1);
                            const barWidth = (d.count / maxCount) * 100;
                            return (
                              <tr key={month} className="border-b border-slate-50 hover:bg-slate-50/50 transition-colors">
                                <td className="px-4 py-2.5">
                                  <span className="font-semibold text-slate-700">{monthLabel(month)}</span>
                                </td>
                                <td className="px-4 py-2.5 text-center font-bold text-slate-800">{d.count}</td>
                                <td className="px-4 py-2.5 text-right font-medium text-blue-600">{fmtNum(d.estimation)}</td>
                                <td className="px-4 py-2.5 text-right font-medium text-green-600">{fmtNum(d.engagement)}</td>
                                  <td className="px-4 py-2.5 text-right font-semibold text-amber-700">{fmtNum(d.montantExtrait)}</td>
                                <td className="px-4 py-2.5">
                                  <div className="flex items-center gap-2">
                                    <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                                      <div className="h-full rounded-full bg-violet-500" style={{ width: `${barWidth}%` }} />
                                    </div>
                                    <span className="text-[10px] text-slate-500 w-6 text-right">{d.count}</span>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                        <tfoot>
                          <tr className="bg-slate-50 font-semibold">
                            <td className="px-4 py-2.5 text-slate-800">Total</td>
                            <td className="px-4 py-2.5 text-center text-slate-800">{monthlyEntries.reduce((s, [, d]) => s + d.count, 0)}</td>
                            <td className="px-4 py-2.5 text-right text-blue-700">{fmtNum(monthlyEntries.reduce((s, [, d]) => s + d.estimation, 0))}</td>
                            <td className="px-4 py-2.5 text-right text-green-700">{fmtNum(monthlyEntries.reduce((s, [, d]) => s + d.engagement, 0))}</td>
                            <td className="px-4 py-2.5"></td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>

                  {/* Monthly Trend Area Chart */}
                  <div className="print:no-break bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
                    <h3 className="text-sm font-bold text-slate-800 mb-4">Tendance Mensuelle</h3>
                    <ResponsiveContainer width="100%" height={350}>
                      <AreaChart data={timelineData} margin={{ top: 10, right: 20, left: 10, bottom: 5 }}>
                        <defs>
                          <linearGradient id="estGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3} />
                            <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                          </linearGradient>
                          <linearGradient id="engGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#16a34a" stopOpacity={0.3} />
                            <stop offset="95%" stopColor="#16a34a" stopOpacity={0} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                        <XAxis dataKey="month" tick={{ fontSize: 10 }} />
                        <YAxis tick={{ fontSize: 10 }} tickFormatter={(v: number) => fmtMDH(v)} />
                        <Tooltip formatter={(v: number) => fmtMDH(v)} contentStyle={{ fontSize: 11, borderRadius: 10 }} />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        <Area type="monotone" dataKey="estimation" name="Estimation" stroke="#3b82f6" fill="url(#estGrad)" strokeWidth={2} />
                        <Area type="monotone" dataKey="engagement" name="Engagement" stroke="#16a34a" fill="url(#engGrad)" strokeWidth={2} />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>

                  {actionBar}
                </div>
                );
              })()}

            </div>
          </div>
          );
        })()}

        {/* ── Full-Screen View: Délais ── */}
        {sidebarTab === 'delais' && (() => {
          // Compute delays between key dates
          type DelayRecord = { id: number; numAO: string; objet: string; entite: string; statut: string; estimation: number; dateOuverture: string; dateJugement: string | null; dateEngagement: string | null; delaiOuvJuge: number | null; delaiOuvEng: number | null; delaiJugeEng: number | null; };
          const delayData: DelayRecord[] = sidebarStatusFiltered.filter(p => isValidDate(p.dateOuverture)).map(p => {
            const dOuv = new Date(p.dateOuverture);
            let delaiOuvJuge: number | null = null;
            let delaiOuvEng: number | null = null;
            let delaiJugeEng: number | null = null;
            if (isValidDate(p.dateJugement)) {
              const dJuge = new Date(p.dateJugement);
              const days = Math.round((dJuge.getTime() - dOuv.getTime()) / (1000 * 60 * 60 * 24));
              delaiOuvJuge = days >= 0 ? days : null; // negative = anomalie de données, laisser vide
            }
            if (isValidDate(p.dateEngagement)) {
              const dEng = new Date(p.dateEngagement);
              const days = Math.round((dEng.getTime() - dOuv.getTime()) / (1000 * 60 * 60 * 24));
              delaiOuvEng = days >= 0 ? days : null;
            }
            if (isValidDate(p.dateJugement) && isValidDate(p.dateEngagement)) {
              const dJuge = new Date(p.dateJugement);
              const dEng = new Date(p.dateEngagement);
              const days = Math.round((dEng.getTime() - dJuge.getTime()) / (1000 * 60 * 60 * 24));
              delaiJugeEng = days >= 0 ? days : null;
            }
            return { id: p.id, numAO: p.numAO || '', objet: p.objet, entite: p.entite, statut: p.situationAvancement, estimation: p.estimationAdmin || 0, dateOuverture: p.dateOuverture, dateJugement: p.dateJugement, dateEngagement: p.dateEngagement, delaiOuvJuge, delaiOuvEng, delaiJugeEng };
          });

          const withOuvJuge = delayData.filter(d => d.delaiOuvJuge !== null);
          const withOuvEng = delayData.filter(d => d.delaiOuvEng !== null);
          const withJugeEng = delayData.filter(d => d.delaiJugeEng !== null);

          const avgOuvJuge = withOuvJuge.length > 0 ? Math.round(withOuvJuge.reduce((s, d) => s + (d.delaiOuvJuge || 0), 0) / withOuvJuge.length) : 0;
          const avgOuvEng = withOuvEng.length > 0 ? Math.round(withOuvEng.reduce((s, d) => s + (d.delaiOuvEng || 0), 0) / withOuvEng.length) : 0;
          const avgJugeEng = withJugeEng.length > 0 ? Math.round(withJugeEng.reduce((s, d) => s + (d.delaiJugeEng || 0), 0) / withJugeEng.length) : 0;

          const minOuvJuge = withOuvJuge.length > 0 ? Math.min(...withOuvJuge.map(d => d.delaiOuvJuge || 0)) : 0;
          const maxOuvJuge = withOuvJuge.length > 0 ? Math.max(...withOuvJuge.map(d => d.delaiOuvJuge || 0)) : 0;
          const minOuvEng = withOuvEng.length > 0 ? Math.min(...withOuvEng.map(d => d.delaiOuvEng || 0)) : 0;
          const maxOuvEng = withOuvEng.length > 0 ? Math.max(...withOuvEng.map(d => d.delaiOuvEng || 0)) : 0;
          const minJugeEng = withJugeEng.length > 0 ? Math.min(...withJugeEng.map(d => d.delaiJugeEng || 0)) : 0;
          const maxJugeEng = withJugeEng.length > 0 ? Math.max(...withJugeEng.map(d => d.delaiJugeEng || 0)) : 0;

          // Distribution buckets
          const bucketSize = 15;
          const makeBuckets = (data: DelayRecord[], key: 'delaiOuvJuge' | 'delaiOuvEng' | 'delaiJugeEng') => {
            if (data.length === 0) return [];
            const vals = data.map(d => d[key] || 0);
            const mn = Math.min(...vals);
            const mx = Math.max(...vals);
            const buckets: { label: string; count: number; min: number; max: number }[] = [];
            for (let i = Math.floor(mn / bucketSize) * bucketSize; i <= mx; i += bucketSize) {
              const label = `${i}-${i + bucketSize}j`;
              const count = vals.filter(v => v >= i && v < i + bucketSize).length;
              buckets.push({ label, count, min: i, max: i + bucketSize });
            }
            return buckets;
          };

          // Per-entity delays
          const entityDelays: Record<string, { count: number; avgOuvJuge: number; avgOuvEng: number; avgJugeEng: number }> = {};
          delayData.forEach(d => {
            if (!entityDelays[d.entite]) entityDelays[d.entite] = { count: 0, avgOuvJuge: 0, avgOuvEng: 0, avgJugeEng: 0 };
            entityDelays[d.entite].count += 1;
          });
          Object.keys(entityDelays).forEach(ent => {
            const entData = delayData.filter(d => d.entite === ent);
            const oj = entData.filter(d => d.delaiOuvJuge !== null);
            const oe = entData.filter(d => d.delaiOuvEng !== null);
            const je = entData.filter(d => d.delaiJugeEng !== null);
            entityDelays[ent].avgOuvJuge = oj.length > 0 ? Math.round(oj.reduce((s, d) => s + (d.delaiOuvJuge || 0), 0) / oj.length) : 0;
            entityDelays[ent].avgOuvEng = oe.length > 0 ? Math.round(oe.reduce((s, d) => s + (d.delaiOuvEng || 0), 0) / oe.length) : 0;
            entityDelays[ent].avgJugeEng = je.length > 0 ? Math.round(je.reduce((s, d) => s + (d.delaiJugeEng || 0), 0) / je.length) : 0;
          });

          // Per-status delays
          const statusDelays: Record<string, { count: number; avgOuvJuge: number; avgOuvEng: number; avgJugeEng: number }> = {};
          delayData.forEach(d => {
            if (!statusDelays[d.statut]) statusDelays[d.statut] = { count: 0, avgOuvJuge: 0, avgOuvEng: 0, avgJugeEng: 0 };
            statusDelays[d.statut].count += 1;
          });
          Object.keys(statusDelays).forEach(st => {
            const stData = delayData.filter(d => d.statut === st);
            const oj = stData.filter(d => d.delaiOuvJuge !== null);
            const oe = stData.filter(d => d.delaiOuvEng !== null);
            const je = stData.filter(d => d.delaiJugeEng !== null);
            statusDelays[st].avgOuvJuge = oj.length > 0 ? Math.round(oj.reduce((s, d) => s + (d.delaiOuvJuge || 0), 0) / oj.length) : 0;
            statusDelays[st].avgOuvEng = oe.length > 0 ? Math.round(oe.reduce((s, d) => s + (d.delaiOuvEng || 0), 0) / oe.length) : 0;
            statusDelays[st].avgJugeEng = je.length > 0 ? Math.round(je.reduce((s, d) => s + (d.delaiJugeEng || 0), 0) / je.length) : 0;
          });

          // AO still pending (ouvert, no jugement yet) — compute days since ouverture
          // Only for AO where ouverture already happened (date <= today), not future planned dates
          const today = new Date();
          const pendingSinceOuv = delayData.filter(d => d.delaiOuvJuge === null).map(d => {
            const ouvDate = new Date(d.dateOuverture);
            const jours = Math.round((today.getTime() - ouvDate.getTime()) / (1000 * 60 * 60 * 24));
            return { ...d, joursEnAttente: jours >= 0 ? jours : null };
          }).filter(d => d.joursEnAttente !== null).sort((a, b) => (b.joursEnAttente || 0) - (a.joursEnAttente || 0));

          // Slowest AO per category
          const slowestOuvJuge = [...delayData].filter(d => d.delaiOuvJuge !== null).sort((a, b) => (b.delaiOuvJuge || 0) - (a.delaiOuvJuge || 0)).slice(0, 10);
          const slowestJugeEng = [...delayData].filter(d => d.delaiJugeEng !== null).sort((a, b) => (b.delaiJugeEng || 0) - (a.delaiJugeEng || 0)).slice(0, 10);
          const slowestOuvEng = [...delayData].filter(d => d.delaiOuvEng !== null).sort((a, b) => (b.delaiOuvEng || 0) - (a.delaiOuvEng || 0)).slice(0, 10);

          // Chart data for recharts
          const bucketChartOJ = makeBuckets(withOuvJuge, 'delaiOuvJuge');
          const bucketChartOE = makeBuckets(withOuvEng, 'delaiOuvEng');
          const bucketChartJE = makeBuckets(withJugeEng, 'delaiJugeEng');

          const statusColorMap: Record<string, string> = { 'Engagé': '#16a34a', 'Jugé': '#8b5cf6', 'En cours de jugement': '#f59e0b', 'Infructueux': '#dc2626', 'Annulé': '#991b1b', 'Publié sur PMP': '#7c3aed', 'DAO Envoyé au CE': '#0891b2', 'A programmer': '#6b7280' };

          return (
          <div className="min-h-screen bg-white text-slate-800 animate-fade-in-up">
            {/* Top Bar */}
            <div className="sticky top-0 z-40 bg-white/80 backdrop-blur-xl border-b border-slate-200 shadow-sm">
              <div className="max-w-[1800px] mx-auto px-4 sm:px-6 lg:px-8 py-3">
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-rose-500 to-orange-500 flex items-center justify-center">
                      <Timer className="w-4 h-4 text-white" />
                    </div>
                    <div>
                      <h2 className="text-sm font-bold text-slate-800">Analyse des Délais</h2>
                      <p className="text-[10px] text-slate-500">Délais entre Ouverture des Plis, Jugement et Engagement</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="relative">
                      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                      <Input placeholder="Rechercher AO..." className="pl-8 h-8 text-xs bg-slate-50 border-slate-200 text-slate-800 placeholder:text-slate-400 w-48" value={sidebarSearch} onChange={(e) => setSidebarSearch(e.target.value)} />
                    </div>
                  </div>
                </div>
              </div>
              {/* Filter Bar */}
              <div className="max-w-[1800px] mx-auto px-4 sm:px-6 lg:px-8 pb-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <Select value={filterEntity} onValueChange={setFilterEntity}>
                    <SelectTrigger className="h-7 text-[10px] w-[130px] bg-white border-slate-200"><SelectValue placeholder="Entité" /></SelectTrigger>
                    <SelectContent>{entities.map(e => <SelectItem key={e} value={e} className="text-[10px]"><span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full" style={{backgroundColor: entityColorMap[e]}} />{e}</span></SelectItem>)}<SelectItem value="all" className="text-[10px]">Toutes les entités</SelectItem></SelectContent>
                  </Select>
                  <Select value={filterStatus} onValueChange={setFilterStatus}>
                    <SelectTrigger className="h-7 text-[10px] w-[140px] bg-white border-slate-200"><SelectValue placeholder="Statut" /></SelectTrigger>
                    <SelectContent>{statuses.map(s => <SelectItem key={s} value={s} className="text-[10px]"><span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full" style={{backgroundColor: statusColor[s]}} />{s}</span></SelectItem>)}<SelectItem value="all" className="text-[10px]">Tous les statuts</SelectItem></SelectContent>
                  </Select>
                  <Select value={filterNature} onValueChange={setFilterNature}>
                    <SelectTrigger className="h-7 text-[10px] w-[120px] bg-white border-slate-200"><SelectValue placeholder="Nature" /></SelectTrigger>
                    <SelectContent>{natures.map(n => <SelectItem key={n} value={n} className="text-[10px]">{n}</SelectItem>)}<SelectItem value="all" className="text-[10px]">Toutes natures</SelectItem></SelectContent>
                  </Select>
                  <Select value={filterType} onValueChange={setFilterType}>
                    <SelectTrigger className="h-7 text-[10px] w-[120px] bg-white border-slate-200"><SelectValue placeholder="Type" /></SelectTrigger>
                    <SelectContent>{types.map(t => <SelectItem key={t} value={t} className="text-[10px]">{t}</SelectItem>)}<SelectItem value="all" className="text-[10px]">Tous types</SelectItem></SelectContent>
                  </Select>
                  <Select value={filterProgramme} onValueChange={setFilterProgramme}>
                    <SelectTrigger className="h-7 text-[10px] w-[120px] bg-white border-slate-200"><SelectValue placeholder="Programme" /></SelectTrigger>
                    <SelectContent>{programmes.map(p => <SelectItem key={p} value={p} className="text-[10px]">{p}</SelectItem>)}<SelectItem value="all" className="text-[10px]">Tous programmes</SelectItem></SelectContent>
                  </Select>
                  <Select value={filterProjet} onValueChange={setFilterProjet}>
                    <SelectTrigger className="h-7 text-[10px] w-[140px] bg-white border-slate-200"><SelectValue placeholder="Projet" /></SelectTrigger>
                    <SelectContent>{projets.map(p => <SelectItem key={p} value={p} className="text-[10px]">{p}</SelectItem>)}<SelectItem value="all" className="text-[10px]">Tous AO</SelectItem></SelectContent>
                  </Select>
                  <Select value={filterSource} onValueChange={setFilterSource}>
                    <SelectTrigger className="h-7 text-[10px] w-[130px] bg-white border-slate-200"><SelectValue placeholder="Source" /></SelectTrigger>
                    <SelectContent>{sources.map(s => <SelectItem key={s} value={s} className="text-[10px]">{s}</SelectItem>)}<SelectItem value="all" className="text-[10px]">Toutes sources</SelectItem></SelectContent>
                  </Select>
                  <span className="text-[10px] text-slate-400 ml-auto">{sidebarStatusFiltered.length} AO</span>
                </div>
              </div>
            </div>

            <div className="max-w-[1800px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
              {/* KPI Summary Cards */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* Ouv -> Jugé */}
                <Card className="border-0 shadow-md overflow-hidden" style={{ borderTop: '4px solid #f59e0b' }}>
                  <CardHeader className="pb-2 pt-4 px-5">
                    <CardTitle className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                      <span className="w-8 h-8 rounded-xl bg-amber-500 flex items-center justify-center shadow-sm"><ArrowLeftRight className="w-4 h-4 text-white" /></span>
                      Délai Ouverture → Jugement
                      <Badge className="text-[9px] bg-amber-100 text-amber-700 border-amber-200 border ml-auto">{withOuvJuge.length} AO</Badge>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="px-5 pb-4">
                    <div className="text-center mb-3">
                      <p className="text-3xl font-bold text-amber-600">{avgOuvJuge} <span className="text-sm text-slate-500">jours</span></p>
                      <p className="text-[10px] text-slate-400">Délai moyen</p>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-center">
                      <div className="bg-amber-50 rounded-lg p-2">
                        <p className="text-[9px] text-slate-500">Min</p>
                        <p className="text-sm font-bold text-amber-700">{minOuvJuge}j</p>
                      </div>
                      <div className="bg-amber-50 rounded-lg p-2">
                        <p className="text-[9px] text-slate-500">Max</p>
                        <p className="text-sm font-bold text-amber-700">{maxOuvJuge}j</p>
                      </div>
                    </div>
                    {/* Distribution */}
                    {bucketChartOJ.length > 0 && (
                      <div className="mt-3 pt-2 border-t border-slate-100 space-y-1">
                        <p className="text-[9px] text-slate-400 uppercase tracking-wider font-medium">Distribution</p>
                        {bucketChartOJ.map(b => (
                          <div key={b.label} className="flex items-center gap-2 text-[9px]">
                            <span className="w-16 text-slate-500 text-right">{b.label}</span>
                            <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                              <div className="h-full rounded-full bg-amber-400" style={{ width: `${withOuvJuge.length > 0 ? (b.count / withOuvJuge.length) * 100 : 0}%` }} />
                            </div>
                            <span className="w-6 text-slate-700 font-bold">{b.count}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>

                {/* Juge -> Eng (2nd étape chronologique) */}
                <Card className="border-0 shadow-md overflow-hidden" style={{ borderTop: '4px solid #16a34a' }}>
                  <CardHeader className="pb-2 pt-4 px-5">
                    <CardTitle className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                      <span className="w-8 h-8 rounded-xl bg-green-500 flex items-center justify-center shadow-sm"><ArrowLeftRight className="w-4 h-4 text-white" /></span>
                      Délai Jugement → Engagement
                      <Badge className="text-[9px] bg-green-100 text-green-700 border-green-200 border ml-auto">{withJugeEng.length} AO</Badge>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="px-5 pb-4">
                    <div className="text-center mb-3">
                      <p className="text-3xl font-bold text-green-600">{avgJugeEng} <span className="text-sm text-slate-500">jours</span></p>
                      <p className="text-[10px] text-slate-400">Délai moyen</p>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-center">
                      <div className="bg-green-50 rounded-lg p-2">
                        <p className="text-[9px] text-slate-500">Min</p>
                        <p className="text-sm font-bold text-green-700">{minJugeEng}j</p>
                      </div>
                      <div className="bg-green-50 rounded-lg p-2">
                        <p className="text-[9px] text-slate-500">Max</p>
                        <p className="text-sm font-bold text-green-700">{maxJugeEng}j</p>
                      </div>
                    </div>
                    {/* Distribution */}
                    {bucketChartJE.length > 0 && (
                      <div className="mt-3 pt-2 border-t border-slate-100 space-y-1">
                        <p className="text-[9px] text-slate-400 uppercase tracking-wider font-medium">Distribution</p>
                        {bucketChartJE.map(b => (
                          <div key={b.label} className="flex items-center gap-2 text-[9px]">
                            <span className="w-16 text-slate-500 text-right">{b.label}</span>
                            <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                              <div className="h-full rounded-full bg-green-400" style={{ width: `${withJugeEng.length > 0 ? (b.count / withJugeEng.length) * 100 : 0}%` }} />
                            </div>
                            <span className="w-6 text-slate-700 font-bold">{b.count}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>

                {/* Ouv -> Eng (3ème étape chronologique — délai global) */}
                <Card className="border-0 shadow-md overflow-hidden" style={{ borderTop: '4px solid #3b82f6' }}>
                  <CardHeader className="pb-2 pt-4 px-5">
                    <CardTitle className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                      <span className="w-8 h-8 rounded-xl bg-blue-500 flex items-center justify-center shadow-sm"><ArrowLeftRight className="w-4 h-4 text-white" /></span>
                      Délai Ouverture → Engagement
                      <Badge className="text-[9px] bg-blue-100 text-blue-700 border-blue-200 border ml-auto">{withOuvEng.length} AO</Badge>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="px-5 pb-4">
                    <div className="text-center mb-3">
                      <p className="text-3xl font-bold text-blue-600">{avgOuvEng} <span className="text-sm text-slate-500">jours</span></p>
                      <p className="text-[10px] text-slate-400">Délai moyen</p>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-center">
                      <div className="bg-blue-50 rounded-lg p-2">
                        <p className="text-[9px] text-slate-500">Min</p>
                        <p className="text-sm font-bold text-blue-700">{minOuvEng}j</p>
                      </div>
                      <div className="bg-blue-50 rounded-lg p-2">
                        <p className="text-[9px] text-slate-500">Max</p>
                        <p className="text-sm font-bold text-blue-700">{maxOuvEng}j</p>
                      </div>
                    </div>
                    {/* Distribution */}
                    {bucketChartOE.length > 0 && (
                      <div className="mt-3 pt-2 border-t border-slate-100 space-y-1">
                        <p className="text-[9px] text-slate-400 uppercase tracking-wider font-medium">Distribution</p>
                        {bucketChartOE.map(b => (
                          <div key={b.label} className="flex items-center gap-2 text-[9px]">
                            <span className="w-16 text-slate-500 text-right">{b.label}</span>
                            <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                              <div className="h-full rounded-full bg-blue-400" style={{ width: `${withOuvEng.length > 0 ? (b.count / withOuvEng.length) * 100 : 0}%` }} />
                            </div>
                            <span className="w-6 text-slate-700 font-bold">{b.count}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>

              {/* Bar Charts for Distribution */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <Card className="border-0 shadow-md">
                  <CardHeader className="pb-2 pt-4 px-5">
                    <CardTitle className="text-xs font-semibold text-slate-700">Distribution Ouv. → Jugé (jours)</CardTitle>
                  </CardHeader>
                  <CardContent className="px-2 pb-4">
                    <div className="h-48">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={bucketChartOJ} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                          <XAxis dataKey="label" tick={{ fontSize: 9 }} />
                          <YAxis tick={{ fontSize: 9 }} allowDecimals={false} />
                          <Tooltip contentStyle={{ fontSize: 10 }} />
                          <Bar dataKey="count" fill="#f59e0b" radius={[4, 4, 0, 0]} name="Nb AO" />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </CardContent>
                </Card>
                <Card className="border-0 shadow-md">
                  <CardHeader className="pb-2 pt-4 px-5">
                    <CardTitle className="text-xs font-semibold text-slate-700">Distribution Jugé → Engagé (jours)</CardTitle>
                  </CardHeader>
                  <CardContent className="px-2 pb-4">
                    <div className="h-48">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={bucketChartJE} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                          <XAxis dataKey="label" tick={{ fontSize: 9 }} />
                          <YAxis tick={{ fontSize: 9 }} allowDecimals={false} />
                          <Tooltip contentStyle={{ fontSize: 10 }} />
                          <Bar dataKey="count" fill="#16a34a" radius={[4, 4, 0, 0]} name="Nb AO" />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </CardContent>
                </Card>
                <Card className="border-0 shadow-md">
                  <CardHeader className="pb-2 pt-4 px-5">
                    <CardTitle className="text-xs font-semibold text-slate-700">Distribution Ouv. → Engagé (jours)</CardTitle>
                  </CardHeader>
                  <CardContent className="px-2 pb-4">
                    <div className="h-48">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={bucketChartOE} margin={{ top: 5, right: 10, left: 0, bottom: 5 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                          <XAxis dataKey="label" tick={{ fontSize: 9 }} />
                          <YAxis tick={{ fontSize: 9 }} allowDecimals={false} />
                          <Tooltip contentStyle={{ fontSize: 10 }} />
                          <Bar dataKey="count" fill="#3b82f6" radius={[4, 4, 0, 0]} name="Nb AO" />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </CardContent>
                </Card>
              </div>

              {/* Per-Entity Delay Analysis */}
              <Card className="border-0 shadow-md overflow-hidden">
                <CardHeader className="pb-2 pt-4 px-5">
                  <CardTitle className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-green-500" />
                    Délais Moyens par Entité
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-[10px] text-slate-600 uppercase tracking-wider">
                          <th className="px-4 py-2.5 text-left">Entité</th>
                          <th className="px-4 py-2.5 text-center">Nb AO</th>
                          <th className="px-4 py-2.5 text-center">Avg Ouv.→Jugé (j)</th>
                          <th className="px-4 py-2.5 text-center">Avg Jugé→Eng. (j)</th>
                          <th className="px-4 py-2.5 text-center">Avg Ouv.→Eng. (j)</th>
                          <th className="px-4 py-2.5 text-left">Comparaison</th>
                        </tr>
                      </thead>
                      <tbody>
                        {Object.entries(entityDelays).sort(([, a], [, b]) => b.avgOuvEng - a.avgOuvEng).map(([name, d]) => {
                          const maxAvg = Math.max(d.avgOuvJuge, d.avgOuvEng, d.avgJugeEng, 1);
                          return (
                            <tr key={name} className="border-b border-slate-50 hover:bg-slate-50/50 transition-colors">
                              <td className="px-4 py-2.5">
                                <div className="flex items-center gap-2">
                                  <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: entityColorMap[name] || '#3b82f6' }} />
                                  <span className="font-semibold text-slate-700">{name}</span>
                                </div>
                              </td>
                              <td className="px-4 py-2.5 text-center font-bold text-slate-800">{d.count}</td>
                              <td className="px-4 py-2.5 text-center">
                                {d.avgOuvJuge > 0 ? (
                                  <span className="font-bold text-amber-600">{d.avgOuvJuge}j</span>
                                ) : <span className="text-slate-300">—</span>}
                              </td>
                              <td className="px-4 py-2.5 text-center">
                                {d.avgJugeEng > 0 ? (
                                  <span className="font-bold text-green-600">{d.avgJugeEng}j</span>
                                ) : <span className="text-slate-300">—</span>}
                              </td>
                              <td className="px-4 py-2.5 text-center">
                                {d.avgOuvEng > 0 ? (
                                  <span className="font-bold text-blue-600">{d.avgOuvEng}j</span>
                                ) : <span className="text-slate-300">—</span>}
                              </td>
                              <td className="px-4 py-2.5">
                                <div className="flex gap-1 items-center">
                                  {d.avgOuvJuge > 0 && (
                                    <div className="h-2 rounded-full bg-amber-400" style={{ width: `${Math.min(100, (d.avgOuvJuge / maxAvg) * 60)}px` }} title={`Ouv→Jugé: ${d.avgOuvJuge}j`} />
                                  )}
                                  {d.avgJugeEng > 0 && (
                                    <div className="h-2 rounded-full bg-green-400" style={{ width: `${Math.min(100, (d.avgJugeEng / maxAvg) * 60)}px` }} title={`Jugé→Eng: ${d.avgJugeEng}j`} />
                                  )}
                                  {d.avgOuvEng > 0 && (
                                    <div className="h-2 rounded-full bg-blue-400" style={{ width: `${Math.min(100, (d.avgOuvEng / maxAvg) * 60)}px` }} title={`Ouv→Eng: ${d.avgOuvEng}j`} />
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>

              {/* Per-Status Delay Analysis */}
              <Card className="border-0 shadow-md overflow-hidden">
                <CardHeader className="pb-2 pt-4 px-5">
                  <CardTitle className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                    <ClipboardList className="w-4 h-4 text-violet-500" />
                    Délais Moyens par Statut
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-[10px] text-slate-600 uppercase tracking-wider">
                          <th className="px-4 py-2.5 text-left">Statut</th>
                          <th className="px-4 py-2.5 text-center">Nb AO</th>
                          <th className="px-4 py-2.5 text-center">Avg Ouv.→Jugé (j)</th>
                          <th className="px-4 py-2.5 text-center">Avg Jugé→Eng. (j)</th>
                          <th className="px-4 py-2.5 text-center">Avg Ouv.→Eng. (j)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {Object.entries(statusDelays).sort(([, a], [, b]) => b.count - a.count).map(([name, d]) => (
                          <tr key={name} className="border-b border-slate-50 hover:bg-slate-50/50 transition-colors">
                            <td className="px-4 py-2.5">
                              <div className="flex items-center gap-2">
                                <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: statusColorMap[name] || '#6b7280' }} />
                                <span className="font-semibold text-slate-700">{name}</span>
                              </div>
                            </td>
                            <td className="px-4 py-2.5 text-center font-bold text-slate-800">{d.count}</td>
                            <td className="px-4 py-2.5 text-center">
                              {d.avgOuvJuge > 0 ? <span className="font-bold text-amber-600">{d.avgOuvJuge}j</span> : <span className="text-slate-300">—</span>}
                            </td>
                            <td className="px-4 py-2.5 text-center">
                              {d.avgJugeEng > 0 ? <span className="font-bold text-green-600">{d.avgJugeEng}j</span> : <span className="text-slate-300">—</span>}
                            </td>
                            <td className="px-4 py-2.5 text-center">
                              {d.avgOuvEng > 0 ? <span className="font-bold text-blue-600">{d.avgOuvEng}j</span> : <span className="text-slate-300">—</span>}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>

              {/* Top 5 Rankings per Delay Type */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                {/* Top 5 Ouv→Jugé */}
                <Card className="border-0 shadow-md overflow-hidden" style={{ borderTop: '4px solid #f59e0b' }}>
                  <CardHeader className="pb-2 pt-4 px-4">
                    <CardTitle className="text-xs font-semibold text-slate-700 flex items-center gap-2">
                      <ArrowLeftRight className="w-3.5 h-3.5 text-amber-500" />
                      Top 5 Ouv. → Jugé
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="p-0">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-amber-50/50 border-b border-amber-100 text-[9px] text-amber-700 uppercase tracking-wider">
                          <th className="px-2 py-1.5 text-center">#</th>
                          <th className="px-2 py-1.5 text-center">N° AO</th>
                          <th className="px-2 py-1.5 text-left">Objet</th>
                          <th className="px-2 py-1.5 text-center font-bold">Jours</th>
                        </tr>
                      </thead>
                      <tbody>
                        {slowestOuvJuge.slice(0, 5).map((d, i) => (
                          <tr key={d.id} className="border-b border-slate-50 hover:bg-amber-50/30 transition-colors">
                            <td className="px-2 py-1.5 text-center">
                              <span className={`inline-flex items-center justify-center w-4 h-4 rounded-full text-[8px] font-bold ${i < 3 ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-600'}`}>{i + 1}</span>
                            </td>
                            <td className="px-2 py-1.5 text-center font-mono text-[10px] text-amber-700 font-bold">{d.numAO || '—'}</td>
                            <td className="px-2 py-1.5 text-slate-700 text-[10px]" title={d.objet}>{d.objet}</td>
                            <td className="px-2 py-1.5 text-center">
                              <span className={`font-bold ${d.delaiOuvJuge! > avgOuvJuge ? 'text-red-600' : 'text-amber-600'}`}>{d.delaiOuvJuge}j</span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </CardContent>
                </Card>

                {/* Top 5 Jugé→Eng */}
                <Card className="border-0 shadow-md overflow-hidden" style={{ borderTop: '4px solid #16a34a' }}>
                  <CardHeader className="pb-2 pt-4 px-4">
                    <CardTitle className="text-xs font-semibold text-slate-700 flex items-center gap-2">
                      <ArrowLeftRight className="w-3.5 h-3.5 text-green-500" />
                      Top 5 Jugé → Engagé
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="p-0">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-green-50/50 border-b border-green-100 text-[9px] text-green-700 uppercase tracking-wider">
                          <th className="px-2 py-1.5 text-center">#</th>
                          <th className="px-2 py-1.5 text-center">N° AO</th>
                          <th className="px-2 py-1.5 text-left">Objet</th>
                          <th className="px-2 py-1.5 text-center font-bold">Jours</th>
                        </tr>
                      </thead>
                      <tbody>
                        {slowestJugeEng.slice(0, 5).map((d, i) => (
                          <tr key={d.id} className="border-b border-slate-50 hover:bg-green-50/30 transition-colors">
                            <td className="px-2 py-1.5 text-center">
                              <span className={`inline-flex items-center justify-center w-4 h-4 rounded-full text-[8px] font-bold ${i < 3 ? 'bg-green-100 text-green-700' : 'bg-slate-100 text-slate-600'}`}>{i + 1}</span>
                            </td>
                            <td className="px-2 py-1.5 text-center font-mono text-[10px] text-green-700 font-bold">{d.numAO || '—'}</td>
                            <td className="px-2 py-1.5 text-slate-700 text-[10px]" title={d.objet}>{d.objet}</td>
                            <td className="px-2 py-1.5 text-center">
                              <span className={`font-bold ${d.delaiJugeEng! > avgJugeEng ? 'text-red-600' : 'text-green-600'}`}>{d.delaiJugeEng}j</span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </CardContent>
                </Card>

                {/* Top 5 Ouv→Eng */}
                <Card className="border-0 shadow-md overflow-hidden" style={{ borderTop: '4px solid #3b82f6' }}>
                  <CardHeader className="pb-2 pt-4 px-4">
                    <CardTitle className="text-xs font-semibold text-slate-700 flex items-center gap-2">
                      <ArrowLeftRight className="w-3.5 h-3.5 text-blue-500" />
                      Top 5 Ouv. → Engagé
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="p-0">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-blue-50/50 border-b border-blue-100 text-[9px] text-blue-700 uppercase tracking-wider">
                          <th className="px-2 py-1.5 text-center">#</th>
                          <th className="px-2 py-1.5 text-center">N° AO</th>
                          <th className="px-2 py-1.5 text-left">Objet</th>
                          <th className="px-2 py-1.5 text-center font-bold">Jours</th>
                        </tr>
                      </thead>
                      <tbody>
                        {slowestOuvEng.slice(0, 5).map((d, i) => (
                          <tr key={d.id} className="border-b border-slate-50 hover:bg-blue-50/30 transition-colors">
                            <td className="px-2 py-1.5 text-center">
                              <span className={`inline-flex items-center justify-center w-4 h-4 rounded-full text-[8px] font-bold ${i < 3 ? 'bg-blue-100 text-blue-700' : 'bg-slate-100 text-slate-600'}`}>{i + 1}</span>
                            </td>
                            <td className="px-2 py-1.5 text-center font-mono text-[10px] text-blue-700 font-bold">{d.numAO || '—'}</td>
                            <td className="px-2 py-1.5 text-slate-700 text-[10px]" title={d.objet}>{d.objet}</td>
                            <td className="px-2 py-1.5 text-center">
                              <span className={`font-bold ${d.delaiOuvEng! > avgOuvEng ? 'text-red-600' : 'text-blue-600'}`}>{d.delaiOuvEng}j</span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </CardContent>
                </Card>
              </div>

              {/* AO en attente (no jugement yet) */}
              {pendingSinceOuv.length > 0 && (
              <Card className="border-0 shadow-md overflow-hidden">
                <CardHeader className="pb-2 pt-4 px-5">
                  <CardTitle className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                    <Clock className="w-4 h-4 text-amber-500" />
                    AO en attente de Jugement
                    <Badge className="text-[9px] bg-amber-100 text-amber-700 border-amber-200 border ml-auto">{pendingSinceOuv.length} AO</Badge>
                  </CardTitle>
                  <p className="text-[10px] text-slate-400">AO avec date d&apos;ouverture mais sans jugement — jours écoulés depuis l&apos;ouverture</p>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-[10px] text-slate-600 uppercase tracking-wider">
                          <th className="px-3 py-2.5 text-center">N° AO</th>
                          <th className="px-3 py-2.5 text-left">Objet</th>
                          <th className="px-3 py-2.5 text-left">Entité</th>
                          <th className="px-3 py-2.5 text-center">Statut</th>
                          <th className="px-3 py-2.5 text-center">Date Ouverture</th>
                          <th className="px-3 py-2.5 text-center font-bold">Jours en attente</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pendingSinceOuv.slice(0, 20).map(d => (
                          <tr key={d.id} className="border-b border-slate-50 hover:bg-slate-50/50 transition-colors">
                            <td className="px-3 py-2 text-center font-mono text-[10px] font-bold text-slate-700">{d.numAO || '—'}</td>
                            <td className="px-3 py-2 text-slate-700" title={d.objet}>{d.objet}</td>
                            <td className="px-3 py-2">
                              <div className="flex items-center gap-1.5">
                                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: entityColorMap[d.entite] || '#3b82f6' }} />
                                <span className="text-slate-600">{d.entite}</span>
                              </div>
                            </td>
                            <td className="px-3 py-2 text-center">
                              <Badge className="text-[9px] border-0" style={{ backgroundColor: `${statusColorMap[d.statut] || '#6b7280'}20`, color: statusColorMap[d.statut] || '#6b7280' }}>{d.statut}</Badge>
                            </td>
                            <td className="px-3 py-2 text-center font-mono text-[10px] text-slate-600">{d.dateOuverture}</td>
                            <td className="px-3 py-2 text-center">
                              <div className="flex items-center justify-center gap-2">
                                <div className="w-20 h-2 bg-slate-100 rounded-full overflow-hidden">
                                  <div className="h-full rounded-full" style={{ width: `${Math.min(100, (d.joursEnAttente / Math.max(...pendingSinceOuv.map(p => p.joursEnAttente), 1)) * 100)}%`, backgroundColor: d.joursEnAttente > 60 ? '#dc2626' : d.joursEnAttente > 30 ? '#f59e0b' : '#16a34a' }} />
                                </div>
                                <span className={`font-bold ${d.joursEnAttente > 60 ? 'text-red-600' : d.joursEnAttente > 30 ? 'text-amber-600' : 'text-green-600'}`}>{d.joursEnAttente}j</span>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
              )}

              {/* Full Detail Table */}
              <Card className="border-0 shadow-md overflow-hidden">
                <CardHeader className="pb-2 pt-4 px-5">
                  <CardTitle className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                    <FileText className="w-4 h-4 text-blue-500" />
                    Détail des Délais par AO
                    <Badge className="text-[9px] bg-blue-100 text-blue-700 border-blue-200 border ml-auto">{delayData.length} AO</Badge>
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-[10px] text-slate-600 uppercase tracking-wider">
                          <th className="px-3 py-2.5 text-center">N° AO</th>
                          <th className="px-3 py-2.5 text-left">Objet</th>
                          <th className="px-3 py-2.5 text-left">Entité</th>
                          <th className="px-3 py-2.5 text-center">Statut</th>
                          <th className="px-3 py-2.5 text-center">Ouv. Plis</th>
                          <th className="px-3 py-2.5 text-center">Jugement</th>
                          <th className="px-3 py-2.5 text-center">Engagement</th>
                          <th className="px-3 py-2.5 text-center text-amber-600">Ouv→Jugé</th>
                          <th className="px-3 py-2.5 text-center text-green-600">Jugé→Eng</th>
                          <th className="px-3 py-2.5 text-center text-blue-600">Ouv→Eng</th>
                        </tr>
                      </thead>
                      <tbody>
                        {delayData.sort((a, b) => {
                          // Sort by Ouv→Eng desc, nulls at bottom
                          if (a.delaiOuvEng === null && b.delaiOuvEng === null) return 0;
                          if (a.delaiOuvEng === null) return 1;
                          if (b.delaiOuvEng === null) return -1;
                          return (b.delaiOuvEng || 0) - (a.delaiOuvEng || 0);
                        }).map(d => (
                          <tr key={d.id} className="border-b border-slate-50 hover:bg-slate-50/50 transition-colors">
                            <td className="px-3 py-2 text-center font-mono text-[10px] font-bold text-slate-700">{d.numAO || '—'}</td>
                            <td className="px-3 py-2 text-slate-700" title={d.objet}>{d.objet}</td>
                            <td className="px-3 py-2">
                              <div className="flex items-center gap-1.5">
                                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: entityColorMap[d.entite] || '#3b82f6' }} />
                                <span className="text-slate-600">{d.entite}</span>
                              </div>
                            </td>
                            <td className="px-3 py-2 text-center">
                              <Badge className="text-[9px] border-0" style={{ backgroundColor: `${statusColorMap[d.statut] || '#6b7280'}20`, color: statusColorMap[d.statut] || '#6b7280' }}>{d.statut}</Badge>
                            </td>
                            <td className="px-3 py-2 text-center font-mono text-[10px] text-slate-600">{d.dateOuverture}</td>
                            <td className="px-3 py-2 text-center font-mono text-[10px] text-slate-600">{d.dateJugement || '—'}</td>
                            <td className="px-3 py-2 text-center font-mono text-[10px] text-slate-600">{d.dateEngagement || '—'}</td>
                            <td className="px-3 py-2 text-center">
                              {d.delaiOuvJuge !== null ? <span className="font-bold text-amber-600">{d.delaiOuvJuge}j</span> : <span className="text-slate-300">—</span>}
                            </td>
                            <td className="px-3 py-2 text-center">
                              {d.delaiJugeEng !== null ? <span className="font-bold text-green-600">{d.delaiJugeEng}j</span> : <span className="text-slate-300">—</span>}
                            </td>
                            <td className="px-3 py-2 text-center">
                              {d.delaiOuvEng !== null ? <span className="font-bold text-blue-600">{d.delaiOuvEng}j</span> : <span className="text-slate-300">—</span>}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
          );
        })()}

        {/* ── Full-Screen View 6: Alertes ── */}
        {sidebarTab === 'alerts' && (() => {
          const alertCategories = [
            {
              key: 'juge-sans-engagement',
              label: 'Jugé sans engagement',
              icon: <DollarSign className="w-4 h-4" />,
              color: '#d97706',
              bg: 'bg-amber-50',
              border: 'border-amber-200',
              textColor: 'text-amber-700',
              headerBg: 'bg-amber-500',
              items: filtered.filter(p => p.situationAvancement === 'Jugé' && (!p.montantEngagement || p.montantEngagement === 0)),
              columns: ['N° AO', 'Entité', 'Objet', 'CP', 'CE', 'Estimation', 'Montant extrait', 'Ouverture Plis', 'Date Jugement'] as const,
              getCellValue: (p: PPMProject, col: string) => {
                if (col === 'N° AO') return p.numAO || '—';
                if (col === 'Entité') return p.entite;
                if (col === 'Objet') return p.objet;
                if (col === 'CP') return fmtNum(p.cp || 0);
                if (col === 'CE') return fmtNum(p.ce || 0);
                if (col === 'Estimation') return fmtMDH(p.estimationAdmin || 0);
                if (col === 'Montant extrait') return fmtM(p.montantExtrait || 0);
                if (col === 'Ouverture Plis') return isValidDate(p.dateOuverture) ? p.dateOuverture : '—';
                if (col === 'Date Jugement') return isValidDate(p.dateJugement) ? p.dateJugement : '—';
                return '';
              },
            },
            {
              key: 'dao-non-publie',
              label: 'DAO envoyé au CE et non encore publié au PMP',
              icon: <Send className="w-4 h-4" />,
              color: '#0891b2',
              bg: 'bg-cyan-50',
              border: 'border-cyan-200',
              textColor: 'text-cyan-700',
              headerBg: 'bg-cyan-500',
              items: filtered.filter(p => p.situationAvancement === 'DAO Envoyé au CE'),
              columns: ['N° AO', 'Entité', 'Objet', 'CP', 'CE', 'Estimation', 'Montant extrait', 'Ouverture Plis', 'Date Jugement'] as const,
              getCellValue: (p: PPMProject, col: string) => {
                if (col === 'N° AO') return p.numAO || '—';
                if (col === 'Entité') return p.entite;
                if (col === 'Objet') return p.objet;
                if (col === 'CP') return fmtNum(p.cp || 0);
                if (col === 'CE') return fmtNum(p.ce || 0);
                if (col === 'Estimation') return fmtMDH(p.estimationAdmin || 0);
                if (col === 'Montant extrait') return fmtM(p.montantExtrait || 0);
                if (col === 'Ouverture Plis') return isValidDate(p.dateOuverture) ? p.dateOuverture : '—';
                if (col === 'Date Jugement') return isValidDate(p.dateJugement) ? p.dateJugement : '—';
                return '';
              },
            },
            {
              key: 'a-programmer',
              label: 'À programmer',
              icon: <AlertCircle className="w-4 h-4" />,
              color: '#6b7280',
              bg: 'bg-slate-50',
              border: 'border-slate-200',
              textColor: 'text-slate-700',
              headerBg: 'bg-slate-500',
              items: filtered.filter(p => p.situationAvancement === 'A programmer'),
              columns: ['N° AO', 'Entité', 'Objet', 'CP', 'CE', 'Estimation', 'Montant extrait', 'Ouverture Plis', 'Date Jugement'] as const,
              getCellValue: (p: PPMProject, col: string) => {
                if (col === 'N° AO') return p.numAO || '—';
                if (col === 'Entité') return p.entite;
                if (col === 'Objet') return p.objet;
                if (col === 'CP') return fmtNum(p.cp || 0);
                if (col === 'CE') return fmtNum(p.ce || 0);
                if (col === 'Estimation') return fmtMDH(p.estimationAdmin || 0);
                if (col === 'Montant extrait') return fmtM(p.montantExtrait || 0);
                if (col === 'Ouverture Plis') return isValidDate(p.dateOuverture) ? p.dateOuverture : '—';
                if (col === 'Date Jugement') return isValidDate(p.dateJugement) ? p.dateJugement : '—';
                return '';
              },
            },
          ];

          const activeAlerts = alertCategories.filter(a => a.items.length > 0);
          const totalAlertCount = activeAlerts.reduce((s, a) => s + a.items.length, 0);
          const totalAlertEstimation = activeAlerts.reduce((s, a) => s + a.items.reduce((ss, p) => ss + (p.estimationAdmin || 0), 0), 0);

          return (
            <div className="min-h-screen bg-white text-slate-800 animate-fade-in-up">
              {/* Top Bar */}
              <div className="print:hidden sticky top-0 z-40 bg-white/80 backdrop-blur-xl border-b border-slate-200 shadow-sm">
                <div className="max-w-[1800px] mx-auto px-4 sm:px-6 lg:px-8 py-3">
                  <div className="flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-amber-500 to-orange-500 flex items-center justify-center">
                        <AlertTriangle className="w-4 h-4 text-white" />
                      </div>
                      <div>
                        <h2 className="text-sm font-bold text-slate-800">Alertes Information</h2>
                        <p className="text-[10px] text-slate-500">Marchés nécessitant une attention particulière</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="relative">
                        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                        <Input placeholder="Rechercher..." className="pl-8 h-8 text-xs bg-slate-50 border-slate-200 text-slate-800 placeholder:text-slate-400 w-48" value={sidebarSearch} onChange={(e) => setSidebarSearch(e.target.value)} />
                      </div>
                    </div>
                  </div>
                </div>
                {/* Filter Bar */}
                <div className="max-w-[1800px] mx-auto px-4 sm:px-6 lg:px-8 pb-3">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Select value={filterEntity} onValueChange={setFilterEntity}>
                      <SelectTrigger className="h-7 text-[10px] w-[130px] bg-white border-slate-200"><SelectValue placeholder="Entité" /></SelectTrigger>
                      <SelectContent>{entities.map(e => <SelectItem key={e} value={e} className="text-[10px]"><span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full" style={{backgroundColor: entityColorMap[e]}} />{e}</span></SelectItem>)}<SelectItem value="all" className="text-[10px]">Toutes les entités</SelectItem></SelectContent>
                    </Select>
                    <Select value={filterStatus} onValueChange={setFilterStatus}>
                      <SelectTrigger className="h-7 text-[10px] w-[140px] bg-white border-slate-200"><SelectValue placeholder="Statut" /></SelectTrigger>
                      <SelectContent>{statuses.map(s => <SelectItem key={s} value={s} className="text-[10px]"><span className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full" style={{backgroundColor: statusColor[s]}} />{s}</span></SelectItem>)}<SelectItem value="all" className="text-[10px]">Tous les statuts</SelectItem></SelectContent>
                    </Select>
                    <Select value={filterNature} onValueChange={setFilterNature}>
                      <SelectTrigger className="h-7 text-[10px] w-[120px] bg-white border-slate-200"><SelectValue placeholder="Nature" /></SelectTrigger>
                      <SelectContent>{natures.map(n => <SelectItem key={n} value={n} className="text-[10px]">{n}</SelectItem>)}<SelectItem value="all" className="text-[10px]">Toutes natures</SelectItem></SelectContent>
                    </Select>
                    <Select value={filterType} onValueChange={setFilterType}>
                      <SelectTrigger className="h-7 text-[10px] w-[120px] bg-white border-slate-200"><SelectValue placeholder="Type" /></SelectTrigger>
                      <SelectContent>{types.map(t => <SelectItem key={t} value={t} className="text-[10px]">{t}</SelectItem>)}<SelectItem value="all" className="text-[10px]">Tous types</SelectItem></SelectContent>
                    </Select>
                    <Select value={filterProgramme} onValueChange={setFilterProgramme}>
                      <SelectTrigger className="h-7 text-[10px] w-[120px] bg-white border-slate-200"><SelectValue placeholder="Programme" /></SelectTrigger>
                      <SelectContent>{programmes.map(p => <SelectItem key={p} value={p} className="text-[10px]">{p}</SelectItem>)}<SelectItem value="all" className="text-[10px]">Tous programmes</SelectItem></SelectContent>
                    </Select>
                    <Select value={filterProjet} onValueChange={setFilterProjet}>
                      <SelectTrigger className="h-7 text-[10px] w-[140px] bg-white border-slate-200"><SelectValue placeholder="Projet" /></SelectTrigger>
                      <SelectContent>{projets.map(p => <SelectItem key={p} value={p} className="text-[10px]">{p}</SelectItem>)}<SelectItem value="all" className="text-[10px]">Tous AO</SelectItem></SelectContent>
                    </Select>
                    <Select value={filterSource} onValueChange={setFilterSource}>
                      <SelectTrigger className="h-7 text-[10px] w-[140px] bg-white border-slate-200"><SelectValue placeholder="Source financement" /></SelectTrigger>
                      <SelectContent>{sources.map(s => <SelectItem key={s} value={s} className="text-[10px]">{s}</SelectItem>)}<SelectItem value="all" className="text-[10px]">Toutes sources</SelectItem></SelectContent>
                    </Select>
                    <Select value={filterAttributaire} onValueChange={setFilterAttributaire}>
                      <SelectTrigger className="h-7 text-[10px] w-[160px] bg-white border-slate-200"><SelectValue placeholder="Attributaire" /></SelectTrigger>
                      <SelectContent>{attributaires.map(a => <SelectItem key={a} value={a} className="text-[10px]">{a}</SelectItem>)}<SelectItem value="all" className="text-[10px]">Tous attributaires</SelectItem></SelectContent>
                    </Select>
                    {hasActiveFilters && (
                      <Button variant="ghost" size="sm" onClick={clearAllFilters} className="h-7 text-[10px] text-red-500 hover:text-red-700 hover:bg-red-50 gap-1">
                        <X className="w-3 h-3" />Réinitialiser
                      </Button>
                    )}
                    <span className="text-[10px] text-slate-400 ml-auto">{filtered.length} / {projects.length} AO</span>
                  </div>
                </div>
              </div>
              {/* Content */}
              <div className="max-w-[1800px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
                {/* Summary Stats */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="bg-white rounded-xl shadow-sm border border-slate-100 p-5 flex items-center gap-4" style={{ borderTop: '4px solid #f59e0b' }}>
                    <div className="w-12 h-12 rounded-xl bg-amber-50 flex items-center justify-center">
                      <AlertTriangle className="w-6 h-6 text-amber-500" />
                    </div>
                    <div>
                      <p className="text-2xl font-bold text-slate-800">{totalAlertCount}</p>
                      <p className="text-[10px] text-slate-500">Total alertes</p>
                    </div>
                  </div>
                  <div className="bg-white rounded-xl shadow-sm border border-slate-100 p-5 flex items-center gap-4" style={{ borderTop: '4px solid #ef4444' }}>
                    <div className="w-12 h-12 rounded-xl bg-red-50 flex items-center justify-center">
                      <AlertCircle className="w-6 h-6 text-red-500" />
                    </div>
                    <div>
                      <p className="text-2xl font-bold text-slate-800">{activeAlerts.length} <span className="text-sm font-normal text-slate-400">/ {alertCategories.length}</span></p>
                      <p className="text-[10px] text-slate-500">Catégories actives</p>
                    </div>
                  </div>
                  <div className="bg-white rounded-xl shadow-sm border border-slate-100 p-5 flex items-center gap-4" style={{ borderTop: '4px solid #3b82f6' }}>
                    <div className="w-12 h-12 rounded-xl bg-blue-50 flex items-center justify-center">
                      <DollarSign className="w-6 h-6 text-blue-500" />
                    </div>
                    <div>
                      <p className="text-2xl font-bold text-slate-800">{fmtMDH(totalAlertEstimation)}</p>
                      <p className="text-[10px] text-slate-500">Estimation à risque</p>
                    </div>
                  </div>
                </div>

                {/* Alert Category Cards */}
                {alertCategories.map(cat => (
                  <div key={cat.key} className={`rounded-xl shadow-sm border ${cat.border} ${cat.bg} overflow-hidden`} style={{ borderLeftWidth: '5px', borderLeftColor: cat.color }}>
                    {/* Category Header */}
                    <div className="flex items-center justify-between px-5 py-3 border-b border-slate-100/50">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-lg flex items-center justify-center text-white shadow-sm" style={{ backgroundColor: cat.color }}>
                          {cat.icon}
                        </div>
                        <div>
                          <h3 className={`text-sm font-semibold ${cat.textColor}`}>{cat.label}</h3>
                          <p className="text-[10px] text-slate-500">{cat.items.length} AO{cat.items.length > 1 ? 's' : ''} concerné{cat.items.length > 1 ? 's' : ''}</p>
                        </div>
                      </div>
                      <Badge className="text-[10px] h-6 border-0 text-white" style={{ backgroundColor: cat.color }}>
                        {cat.items.length}
                      </Badge>
                    </div>
                    {/* Category Table */}
                    {cat.items.length > 0 ? (
                      <div className="overflow-x-auto">
                        <table className="w-full text-[11px]">
                          <thead>
                            <tr className="bg-slate-50/80">
                              {cat.columns.map(col => (
                                <th key={col} className={`px-4 py-2 text-left font-semibold text-slate-600 ${col === 'Objet' ? 'min-w-[200px]' : ''}`}>{col}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100/50">
                            {cat.items.map((p, i) => (
                              <tr key={p.id || i} className="hover:bg-white/60 transition-colors">
                                {cat.columns.map(col => (
                                  <td key={col} className={`px-4 py-2 ${col === 'Objet' ? 'font-medium text-slate-800 max-w-[400px]' : col === 'N° AO' ? 'font-mono text-slate-600 whitespace-nowrap' : col === 'Estimation' ? 'font-semibold text-blue-700 whitespace-nowrap' : col === 'Montant extrait' ? 'font-semibold text-amber-700 whitespace-nowrap' : (col === 'CP' || col === 'CE') ? 'font-medium text-slate-700 whitespace-nowrap' : 'text-slate-600 whitespace-nowrap'}`}>
                                    {cat.getCellValue(p, col)}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div className="px-5 py-6 text-center">
                        <CheckCircle2 className="w-8 h-8 text-green-400 mx-auto mb-2" />
                        <p className="text-xs text-slate-400">Aucune alerte dans cette catégorie</p>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          );
        })()}

        {/* ── Dashboard Content ── */}
        {sidebarTab === 'dashboard' && (
        <div className="bg-gradient-to-br from-slate-50 via-white to-blue-50/30 min-h-screen">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* ── Upload Section ── */}
        {showUpload && (
          <Card className="border-0 shadow-lg glass-card animate-fade-in-up">
            <CardContent className="p-6">
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                    <Upload className="w-4 h-4 text-blue-500" />
                    Mettre à jour le fichier source
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Uploadez un nouveau fichier Excel pour actualiser automatiquement la vue d'ensemble
                  </p>
                </div>
                <Button variant="ghost" size="sm" onClick={() => setShowUpload(false)} className="text-xs h-7 rounded-full">
                  Fermer
                </Button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Upload zone */}
                <FileUploader onUploadSuccess={handleUploadSuccess} />

                {/* Current file info */}
                <div className="space-y-4">
                  <div className="bg-slate-50/80 rounded-xl p-4 space-y-3">
                    <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Fichier actuel</h4>
                    {data.fileName ? (
                      <>
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-xl bg-blue-100 flex items-center justify-center">
                            <FileSpreadsheet className="w-5 h-5 text-blue-600" />
                          </div>
                          <div>
                            <p className="text-sm font-medium text-slate-700">{data.fileName}</p>
                            <p className="text-xs text-slate-400">
                              {data.fileSize ? fmtFileSize(data.fileSize) : ''} — Checksum: {data.fileChecksum?.substring(0, 8)}...
                            </p>
                          </div>
                        </div>
                        <Separator />
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <p className="text-[10px] text-slate-400">Dernière modification</p>
                            <p className="text-xs font-medium text-slate-600">
                              {data.fileLastModified ? new Date(data.fileLastModified).toLocaleString('fr-FR') : '—'}
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] text-slate-400">Marchés détectés</p>
                            <p className="text-xs font-medium text-slate-600">{projects.length} AO</p>
                          </div>
                          <div>
                            <p className="text-[10px] text-slate-400">Dernière lecture</p>
                            <p className="text-xs font-medium text-slate-600">
                              {new Date(data.lastUpdated).toLocaleString('fr-FR')}
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] text-slate-400">Sync auto</p>
                            <p className="text-xs font-medium text-green-600">
                              {autoRefresh ? 'Active (5s)' : 'En pause'}
                            </p>
                          </div>
                        </div>
                      </>
                    ) : (
                      <p className="text-xs text-slate-400">Aucun fichier chargé</p>
                    )}
                  </div>

                  <div className="bg-gradient-to-br from-blue-50 to-violet-50 rounded-xl p-4 space-y-2 border border-blue-100/50">
                    <h4 className="text-xs font-semibold text-blue-700">Comment ça marche ?</h4>
                    <ul className="space-y-1.5 text-xs text-blue-600">
                      <li className="flex items-start gap-2">
                        <span className="w-4 h-4 rounded-full bg-blue-200 text-blue-700 flex items-center justify-center text-[9px] font-bold shrink-0 mt-0.5">1</span>
                        Uploadez un nouveau fichier Excel (.xlsx ou .xls)
                      </li>
                      <li className="flex items-start gap-2">
                        <span className="w-4 h-4 rounded-full bg-blue-200 text-blue-700 flex items-center justify-center text-[9px] font-bold shrink-0 mt-0.5">2</span>
                        La vue d'ensemble se recharge automatiquement avec les nouvelles données
                      </li>
                      <li className="flex items-start gap-2">
                        <span className="w-4 h-4 rounded-full bg-blue-200 text-blue-700 flex items-center justify-center text-[9px] font-bold shrink-0 mt-0.5">3</span>
                        Si vous remplacez le fichier sur le serveur, la détection auto le repère en 5 secondes
                      </li>
                    </ul>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* ── Global Filters Bar ── */}
        <Card className="border-0 shadow-md glass-card animate-fade-in-up" style={{ animationDelay: '0.1s' }}>
          <CardContent className="p-4">
            <div className="flex flex-col gap-4">
              {/* Filter row */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                {/* Search */}
                <div className="relative flex-1 min-w-0">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <Input
                    placeholder="Rechercher par objet, entité, attributaire..."
                    className="pl-9 h-10 text-sm bg-slate-50/80 border-slate-200 focus:bg-white transition-all duration-300"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                  />
                </div>

                {/* Nature filter */}
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider whitespace-nowrap">Nature</span>
                  <Select value={filterNature} onValueChange={setFilterNature}>
                    <SelectTrigger className="w-full sm:w-44 h-10 text-sm bg-slate-50/80 border-slate-200 transition-all duration-300">
                      <SelectValue placeholder="Nature" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Toutes natures</SelectItem>
                      {natures.map(n => (
                        <SelectItem key={n} value={n}>{n} ({projects.filter(p => p.natureBudget === n).length})</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Type filter */}
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider whitespace-nowrap">Type</span>
                  <Select value={filterType} onValueChange={setFilterType}>
                    <SelectTrigger className="w-full sm:w-40 h-10 text-sm bg-slate-50/80 border-slate-200 transition-all duration-300">
                      <SelectValue placeholder="Type" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Tous types</SelectItem>
                      {types.map(t => (
                        <SelectItem key={t} value={t}>{t} ({projects.filter(p => p.typeBudget === t).length})</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Entity filter */}
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider whitespace-nowrap">Entité</span>
                  <Select value={filterEntity} onValueChange={setFilterEntity}>
                    <SelectTrigger className="w-full sm:w-36 h-10 text-sm bg-slate-50/80 border-slate-200 transition-all duration-300">
                      <SelectValue placeholder="Entité" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Toutes entités</SelectItem>
                      {entities.map(e => (
                        <SelectItem key={e} value={e}>{e} ({projects.filter(p => p.entite === e).length})</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Status filter */}
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider whitespace-nowrap">Statut</span>
                  <Select value={filterStatus} onValueChange={setFilterStatus}>
                    <SelectTrigger className="w-full sm:w-52 h-10 text-sm bg-slate-50/80 border-slate-200 transition-all duration-300">
                      <SelectValue placeholder="Statut" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Tous statuts</SelectItem>
                      {statuses.map(s => (
                        <SelectItem key={s} value={s}>
                          <span className="flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full inline-block" style={{ backgroundColor: statusColor[s] }} />
                            {s} ({projects.filter(p => p.situationAvancement === s).length})
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Second filter row: Programme, Projet, Source, Attributaire */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                {/* Programme filter */}
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider whitespace-nowrap">Programme</span>
                  <Select value={filterProgramme} onValueChange={setFilterProgramme}>
                    <SelectTrigger className="w-full sm:w-48 h-10 text-sm bg-slate-50/80 border-slate-200 transition-all duration-300">
                      <SelectValue placeholder="Programme" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Tous programmes</SelectItem>
                      {programmes.map(p => (
                        <SelectItem key={p} value={p}>{p} ({projects.filter(pr => pr.programme === p).length})</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Projet filter */}
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider whitespace-nowrap">Projet</span>
                  <Select value={filterProjet} onValueChange={setFilterProjet}>
                    <SelectTrigger className="w-full sm:w-48 h-10 text-sm bg-slate-50/80 border-slate-200 transition-all duration-300">
                      <SelectValue placeholder="Projet" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Tous AO</SelectItem>
                      {projets.map(p => (
                        <SelectItem key={p} value={p}>{p} ({projects.filter(pr => pr.projet === p).length})</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Source de financement filter */}
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider whitespace-nowrap">Source</span>
                  <Select value={filterSource} onValueChange={setFilterSource}>
                    <SelectTrigger className="w-full sm:w-52 h-10 text-sm bg-slate-50/80 border-slate-200 transition-all duration-300">
                      <SelectValue placeholder="Source" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Toutes sources</SelectItem>
                      {sources.map(s => (
                        <SelectItem key={s} value={s}>{s} ({projects.filter(pr => pr.sourceFinancement === s).length})</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Attributaire filter */}
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider whitespace-nowrap">Attributaire</span>
                  <Select value={filterAttributaire} onValueChange={setFilterAttributaire}>
                    <SelectTrigger className="w-full sm:w-52 h-10 text-sm bg-slate-50/80 border-slate-200 transition-all duration-300">
                      <SelectValue placeholder="Attributaire" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Tous attributaires</SelectItem>
                      {attributaires.map(a => (
                        <SelectItem key={a} value={a}>{a} ({projects.filter(pr => pr.attributaire === a).length})</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Active filters + result count */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 flex-wrap">
                  {hasActiveFilters && (
                    <>
                      {filterNature !== 'all' && (
                        <Badge className="bg-cyan-50 text-cyan-700 border-cyan-200 hover:bg-cyan-100 gap-1 cursor-pointer transition-all duration-200" onClick={() => setFilterNature('all')}>
                          Nature: {filterNature} <XCircle className="w-3 h-3" />
                        </Badge>
                      )}
                      {filterType !== 'all' && (
                        <Badge className="bg-violet-50 text-violet-700 border-violet-200 hover:bg-violet-100 gap-1 cursor-pointer transition-all duration-200" onClick={() => setFilterType('all')}>
                          Type: {filterType} <XCircle className="w-3 h-3" />
                        </Badge>
                      )}
                      {filterEntity !== 'all' && (
                        <Badge className="bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100 gap-1 cursor-pointer transition-all duration-200" onClick={() => setFilterEntity('all')}>
                          Entité: {filterEntity} <XCircle className="w-3 h-3" />
                        </Badge>
                      )}
                      {filterStatus !== 'all' && (
                        <Badge className="bg-green-50 text-green-700 border-green-200 hover:bg-green-100 gap-1 cursor-pointer transition-all duration-200" onClick={() => setFilterStatus('all')}>
                          Statut: {filterStatus} <XCircle className="w-3 h-3" />
                        </Badge>
                      )}
                      {filterProgramme !== 'all' && (
                        <Badge className="bg-orange-50 text-orange-700 border-orange-200 hover:bg-orange-100 gap-1 cursor-pointer transition-all duration-200" onClick={() => setFilterProgramme('all')}>
                          Programme: {filterProgramme} <XCircle className="w-3 h-3" />
                        </Badge>
                      )}
                      {filterProjet !== 'all' && (
                        <Badge className="bg-pink-50 text-pink-700 border-pink-200 hover:bg-pink-100 gap-1 cursor-pointer transition-all duration-200" onClick={() => setFilterProjet('all')}>
                          Projet: {filterProjet} <XCircle className="w-3 h-3" />
                        </Badge>
                      )}
                      {filterSource !== 'all' && (
                        <Badge className="bg-teal-50 text-teal-700 border-teal-200 hover:bg-teal-100 gap-1 cursor-pointer transition-all duration-200" onClick={() => setFilterSource('all')}>
                          Source: {filterSource} <XCircle className="w-3 h-3" />
                        </Badge>
                      )}
                      {filterAttributaire !== 'all' && (
                        <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100 gap-1 cursor-pointer transition-all duration-200" onClick={() => setFilterAttributaire('all')}>
                          Attributaire: {filterAttributaire} <XCircle className="w-3 h-3" />
                        </Badge>
                      )}
                      <Button variant="ghost" size="sm" onClick={clearAllFilters} className="text-[10px] h-6 text-slate-400 hover:text-red-500 transition-all duration-200">
                        Effacer tout
                      </Button>
                    </>
                  )}
                  {!hasActiveFilters && !searchTerm && (
                    <span className="text-[10px] text-slate-400">Aucun filtre actif — affichage de tous les AO</span>
                  )}
                </div>
                <span className="text-xs font-medium text-slate-500">
                  {filtered.length} / {projects.length} AO
                </span>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* ── 1. Indicateurs clés nombre AO ── */}
        <section className="animate-fade-in-up" style={{ animationDelay: '0.1s' }}>
          <h2 className="text-sm font-semibold text-slate-700 mb-3 flex items-center gap-2">
            <FileText className="w-4 h-4 text-blue-500" />
            1. Indicateurs Clés — Nombre AO
          </h2>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* AO Ouvert */}
            <Card className="border-0 shadow-md overflow-hidden" style={{ borderTop: '4px solid #3b82f6' }}>
              <CardHeader className="pb-2 pt-4 px-5">
                <CardTitle className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                  <span className="w-8 h-8 rounded-xl bg-blue-500 flex items-center justify-center shadow-sm"><Scale className="w-4.5 h-4.5 text-white" /></span>
                  AO Ouvert
                  <Badge className="text-[9px] bg-blue-100 text-blue-700 border-blue-200 border ml-auto">{aoOuvertCount} AO ({filtered.length > 0 ? Math.round((aoOuvertCount / filtered.length) * 100) : 0}%)</Badge>
                </CardTitle>
                <p className="text-[10px] text-slate-400">En cours de jugement, Jugé, Engagé, Infructueux, Annulé</p>
              </CardHeader>
              <CardContent className="px-5 pb-4">
                <div className="grid grid-cols-5 gap-3">
                  {[
                    { label: 'En cours jugement', count: filteredStatusCount['En cours de jugement'] || 0, color: '#f59e0b', icon: <Gavel className="w-3.5 h-3.5" /> },
                    { label: 'Jugé', count: filteredStatusCount['Jugé'] || 0, color: '#8b5cf6', icon: <FileCheck className="w-3.5 h-3.5" /> },
                    { label: 'Engagé', count: filteredStatusCount['Engagé'] || 0, color: '#16a34a', icon: <CheckCircle2 className="w-3.5 h-3.5" /> },
                    { label: 'Infructueux', count: filteredStatusCount['Infructueux'] || 0, color: '#dc2626', icon: <FileX className="w-3.5 h-3.5" /> },
                    { label: 'Annulé', count: filteredStatusCount['Annulé'] || 0, color: '#991b1b', icon: <Ban className="w-3.5 h-3.5" /> },
                  ].map(item => {
                    const taux = filtered.length > 0 ? Math.round((item.count / filtered.length) * 100) : 0;
                    return (
                    <div key={item.label} className="text-center group">
                      <div className="w-10 h-10 mx-auto rounded-xl flex items-center justify-center text-white shadow-md group-hover:shadow-lg transition-all duration-200 group-hover:scale-110" style={{ backgroundColor: item.color }}>
                        {item.icon}
                      </div>
                      <p className="text-lg font-bold mt-1.5" style={{ color: item.color }}>{item.count}</p>
                      <p className="text-[8px] text-slate-500 uppercase tracking-wider font-medium">{item.label}</p>
                      <div className="mt-1 h-1 bg-slate-100 rounded-full overflow-hidden">
                        <div className="h-full rounded-full transition-all duration-700" style={{ width: `${Math.min(100, taux)}%`, backgroundColor: item.color }} />
                      </div>
                      <p className="text-[8px] font-bold mt-0.5" style={{ color: item.color }}>{taux}%</p>
                    </div>
                  );})}
                </div>
                {/* Stacked bar AO Ouvert */}
                <div className="mt-3">
                  <div className="h-3 bg-slate-100 rounded-full overflow-hidden flex">
                    {[
                      { count: filteredStatusCount['En cours de jugement'] || 0, color: '#f59e0b' },
                      { count: filteredStatusCount['Jugé'] || 0, color: '#8b5cf6' },
                      { count: filteredStatusCount['Engagé'] || 0, color: '#16a34a' },
                      { count: filteredStatusCount['Infructueux'] || 0, color: '#dc2626' },
                      { count: filteredStatusCount['Annulé'] || 0, color: '#991b1b' },
                    ].map((s, i) => (
                      <div key={i} className="h-full transition-all duration-700" style={{ width: `${filtered.length > 0 ? (s.count / filtered.length) * 100 : 0}%`, backgroundColor: s.color }} />
                    ))}
                  </div>
                </div>
                {/* Financial KPIs */}
                <div className="mt-3 pt-2 border-t border-slate-100 grid grid-cols-3 gap-2 text-[10px]">
                  <div className="bg-blue-50 rounded-lg p-2 text-center">
                    <p className="text-slate-500">CP</p>
                    <p className="font-bold text-blue-700">{fmtMDH(aoOuvertCP)}</p>
                  </div>
                  <div className="bg-cyan-50 rounded-lg p-2 text-center">
                    <p className="text-slate-500">CE</p>
                    <p className="font-bold text-cyan-700">{fmtMDH(aoOuvertCE)}</p>
                  </div>
                  <div className="bg-amber-50 rounded-lg p-2 text-center">
                    <p className="text-slate-500">Estim.</p>
                    <p className="font-bold text-amber-700">{fmtMDH(aoOuvertEstimation)}</p>
                  </div>
                </div>
                {/* Taux Eng. CP / CE */}
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <div className="bg-violet-50 rounded-lg p-2 text-center space-y-1">
                    <p className="text-[9px] text-slate-500 uppercase tracking-wider font-medium">Taux Eng. CP</p>
                    <div className="h-2 bg-violet-100 rounded-full overflow-hidden">
                      <div className="h-full rounded-full transition-all duration-700" style={{ width: `${Math.min(100, aoOuvertCP > 0 ? Math.round((aoOuvertEngCP / aoOuvertCP) * 100) : 0)}%`, backgroundColor: '#7c3aed' }} />
                    </div>
                    <p className="text-sm font-bold text-violet-700">{aoOuvertCP > 0 ? Math.round((aoOuvertEngCP / aoOuvertCP) * 100) : 0}%</p>
                    <p className="text-[8px] text-slate-400">{fmtMDH(aoOuvertEngCP)} / {fmtMDH(aoOuvertCP)}</p>
                  </div>
                  <div className="bg-teal-50 rounded-lg p-2 text-center space-y-1">
                    <p className="text-[9px] text-slate-500 uppercase tracking-wider font-medium">Taux Eng. CE</p>
                    <div className="h-2 bg-teal-100 rounded-full overflow-hidden">
                      <div className="h-full rounded-full transition-all duration-700" style={{ width: `${Math.min(100, aoOuvertCE > 0 ? Math.round((aoOuvertEngCE / aoOuvertCE) * 100) : 0)}%`, backgroundColor: '#0d9488' }} />
                    </div>
                    <p className="text-sm font-bold text-teal-700">{aoOuvertCE > 0 ? Math.round((aoOuvertEngCE / aoOuvertCE) * 100) : 0}%</p>
                    <p className="text-[8px] text-slate-400">{fmtMDH(aoOuvertEngCE)} / {fmtMDH(aoOuvertCE)}</p>
                  </div>
                </div>
                {/* Taux Engagement / Estimation */}
                <div className="mt-2 bg-green-50 rounded-lg p-2 text-center space-y-1">
                  <p className="text-[9px] text-slate-500 uppercase tracking-wider font-medium">Taux Engagement / Estimation</p>
                  <div className="h-2 bg-green-100 rounded-full overflow-hidden">
                    <div className="h-full rounded-full transition-all duration-700" style={{ width: `${Math.min(100, aoOuvertEstimation > 0 ? Math.round((aoOuvertEngagement / aoOuvertEstimation) * 100) : 0)}%`, backgroundColor: '#16a34a' }} />
                  </div>
                  <p className="text-sm font-bold text-green-700">{aoOuvertEstimation > 0 ? Math.round((aoOuvertEngagement / aoOuvertEstimation) * 100) : 0}%</p>
                  <p className="text-[8px] text-slate-400">{fmtMDH(aoOuvertEngagement)} / {fmtMDH(aoOuvertEstimation)}</p>
                </div>
              </CardContent>
            </Card>
            {/* AO Restants */}
            <Card className="border-0 shadow-md overflow-hidden" style={{ borderTop: '4px solid #f59e0b' }}>
              <CardHeader className="pb-2 pt-4 px-5">
                <CardTitle className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                  <span className="w-8 h-8 rounded-xl bg-amber-500 flex items-center justify-center shadow-sm"><Clock className="w-4.5 h-4.5 text-white" /></span>
                  AO Restants
                  <Badge className="text-[9px] bg-amber-100 text-amber-700 border-amber-200 border ml-auto">{aoRestantsCount} AO ({filtered.length > 0 ? Math.round((aoRestantsCount / filtered.length) * 100) : 0}%)</Badge>
                </CardTitle>
                <p className="text-[10px] text-slate-400">Publié Portail, Envoyé au CE, À programmer</p>
              </CardHeader>
              <CardContent className="px-5 pb-4">
                <div className="grid grid-cols-3 gap-4">
                  {[
                    { label: 'Publié sur PMP', count: filteredStatusCount['Publié sur PMP'] || 0, color: '#7c3aed', icon: <Megaphone className="w-4 h-4" /> },
                    { label: 'DAO au CE', count: filteredStatusCount['DAO Envoyé au CE'] || 0, color: '#0891b2', icon: <FileSignature className="w-4 h-4" /> },
                    { label: 'À programmer', count: filteredStatusCount['A programmer'] || 0, color: '#6b7280', icon: <ListTodo className="w-4 h-4" /> },
                  ].map(item => {
                    const taux = filtered.length > 0 ? Math.round((item.count / filtered.length) * 100) : 0;
                    return (
                    <div key={item.label} className="text-center group">
                      <div className="w-12 h-12 mx-auto rounded-xl flex items-center justify-center text-white shadow-md group-hover:shadow-lg transition-all duration-200 group-hover:scale-110" style={{ backgroundColor: item.color }}>
                        {item.icon}
                      </div>
                      <p className="text-xl font-bold mt-1.5" style={{ color: item.color }}>{item.count}</p>
                      <p className="text-[8px] text-slate-500 uppercase tracking-wider font-medium">{item.label}</p>
                      <div className="mt-1 h-1 bg-slate-100 rounded-full overflow-hidden">
                        <div className="h-full rounded-full transition-all duration-700" style={{ width: `${Math.min(100, taux)}%`, backgroundColor: item.color }} />
                      </div>
                      <p className="text-[8px] font-bold mt-0.5" style={{ color: item.color }}>{taux}%</p>
                    </div>
                  );})}
                </div>
                {/* Stacked bar AO Restants */}
                <div className="mt-3">
                  <div className="h-3 bg-slate-100 rounded-full overflow-hidden flex">
                    {[
                      { count: filteredStatusCount['Publié sur PMP'] || 0, color: '#7c3aed' },
                      { count: filteredStatusCount['DAO Envoyé au CE'] || 0, color: '#0891b2' },
                      { count: filteredStatusCount['A programmer'] || 0, color: '#6b7280' },
                    ].map((s, i) => (
                      <div key={i} className="h-full transition-all duration-700" style={{ width: `${filtered.length > 0 ? (s.count / filtered.length) * 100 : 0}%`, backgroundColor: s.color }} />
                    ))}
                  </div>
                </div>
                {/* Financial KPIs */}
                <div className="mt-3 pt-2 border-t border-slate-100 grid grid-cols-3 gap-2 text-[10px]">
                  <div className="bg-blue-50 rounded-lg p-2 text-center">
                    <p className="text-slate-500">CP</p>
                    <p className="font-bold text-blue-700">{fmtMDH(aoRestantsCP)}</p>
                  </div>
                  <div className="bg-cyan-50 rounded-lg p-2 text-center">
                    <p className="text-slate-500">CE</p>
                    <p className="font-bold text-cyan-700">{fmtMDH(aoRestantsCE)}</p>
                  </div>
                  <div className="bg-amber-50 rounded-lg p-2 text-center">
                    <p className="text-slate-500">Estim.</p>
                    <p className="font-bold text-amber-700">{fmtMDH(aoRestantsEstimation)}</p>
                  </div>
                </div>
                {/* Taux Eng. CP / CE */}
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <div className="bg-violet-50 rounded-lg p-2 text-center space-y-1">
                    <p className="text-[9px] text-slate-500 uppercase tracking-wider font-medium">Taux Eng. CP</p>
                    <div className="h-2 bg-violet-100 rounded-full overflow-hidden">
                      <div className="h-full rounded-full transition-all duration-700" style={{ width: `${Math.min(100, aoRestantsCP > 0 ? Math.round((aoRestantsEngCP / aoRestantsCP) * 100) : 0)}%`, backgroundColor: '#7c3aed' }} />
                    </div>
                    <p className="text-sm font-bold text-violet-700">{aoRestantsCP > 0 ? Math.round((aoRestantsEngCP / aoRestantsCP) * 100) : 0}%</p>
                    <p className="text-[8px] text-slate-400">{fmtMDH(aoRestantsEngCP)} / {fmtMDH(aoRestantsCP)}</p>
                  </div>
                  <div className="bg-teal-50 rounded-lg p-2 text-center space-y-1">
                    <p className="text-[9px] text-slate-500 uppercase tracking-wider font-medium">Taux Eng. CE</p>
                    <div className="h-2 bg-teal-100 rounded-full overflow-hidden">
                      <div className="h-full rounded-full transition-all duration-700" style={{ width: `${Math.min(100, aoRestantsCE > 0 ? Math.round((aoRestantsEngCE / aoRestantsCE) * 100) : 0)}%`, backgroundColor: '#0d9488' }} />
                    </div>
                    <p className="text-sm font-bold text-teal-700">{aoRestantsCE > 0 ? Math.round((aoRestantsEngCE / aoRestantsCE) * 100) : 0}%</p>
                    <p className="text-[8px] text-slate-400">{fmtMDH(aoRestantsEngCE)} / {fmtMDH(aoRestantsCE)}</p>
                  </div>
                </div>
                {/* Taux Engagement / Estimation */}
                <div className="mt-2 bg-green-50 rounded-lg p-2 text-center space-y-1">
                  <p className="text-[9px] text-slate-500 uppercase tracking-wider font-medium">Taux Engagement / Estimation</p>
                  <div className="h-2 bg-green-100 rounded-full overflow-hidden">
                    <div className="h-full rounded-full transition-all duration-700" style={{ width: `${Math.min(100, aoRestantsEstimation > 0 ? 0 : 0)}%`, backgroundColor: '#16a34a' }} />
                  </div>
                  <p className="text-sm font-bold text-green-700">0%</p>
                  <p className="text-[8px] text-slate-400">0 MDH / {fmtMDH(aoRestantsEstimation)}</p>
                </div>
              </CardContent>
            </Card>
          </div>
        </section>

        {/* ── 2. Indicateurs clés montant (MDH) ── */}
        <section className="animate-fade-in-up" style={{ animationDelay: '0.13s' }}>
          <h2 className="text-sm font-semibold text-slate-700 mb-3 flex items-center gap-2">
            <DollarSign className="w-4 h-4 text-green-500" />
            2. Indicateurs Clés — Montants (MDH)
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3">
            {[
              { label: 'CP', value: filteredKpis.totalCP / 1_000_000, color: '#3b82f6', icon: '💰', rate: null },
              { label: 'CE', value: filteredKpis.totalCE / 1_000_000, color: '#06b6d4', icon: '🏦', rate: null },
              { label: 'Total Crédits (CP+CE)', value: (filteredKpis.totalCP + filteredKpis.totalCE) / 1_000_000, color: '#0f766e', icon: '💵', rate: filteredKpis.totalCE > 0 ? Math.round((filteredKpis.totalCP / (filteredKpis.totalCP + filteredKpis.totalCE)) * 100) : 0, rateLabel: 'CP/Crédits' },
              { label: 'Estimation', value: filteredKpis.totalEstimation / 1_000_000, color: '#d97706', icon: '📊', rate: null },
              { label: 'Engagement CP', value: filteredKpis.totalEngagementCP / 1_000_000, color: '#7c3aed', icon: '📝', rate: filteredKpis.totalCP > 0 ? Math.round((filteredKpis.totalEngagementCP / filteredKpis.totalCP) * 100) : 0, rateLabel: 'Eng/CP' },
              { label: 'Engagement CE', value: filteredKpis.totalEngagementCE / 1_000_000, color: '#0891b2', icon: '📋', rate: filteredKpis.totalCE > 0 ? Math.round((filteredKpis.totalEngagementCE / filteredKpis.totalCE) * 100) : 0, rateLabel: 'Eng/CE' },
              { label: 'Engagement Total', value: filteredKpis.totalEngagement / 1_000_000, color: '#16a34a', icon: '✅', rate: filteredKpis.totalEstimation > 0 ? Math.round((filteredKpis.totalEngagement / filteredKpis.totalEstimation) * 100) : 0, rateLabel: 'Eng/Estim' },
            ].map(item => (
              <Card key={item.label} className="border-0 shadow-sm hover:shadow-md transition-all duration-300 overflow-hidden" style={{ borderTop: `3px solid ${item.color}` }}>
                <CardContent className="p-4 text-center space-y-1">
                  <p className="text-[9px] text-slate-400 uppercase tracking-wider font-medium">{item.label}</p>
                  <p className="text-lg font-bold text-slate-800">{item.value.toFixed(2)} <span className="text-xs text-slate-500">MDH</span></p>
                  {item.rate !== null && (
                    <div className="mt-1 space-y-1">
                      <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div className="h-full rounded-full transition-all duration-700" style={{ width: `${Math.min(100, item.rate)}%`, backgroundColor: item.rate >= 50 ? '#16a34a' : item.rate >= 25 ? '#d97706' : '#dc2626' }} />
                      </div>
                      <p className="text-[10px] font-bold" style={{ color: item.rate >= 50 ? '#16a34a' : item.rate >= 25 ? '#d97706' : '#dc2626' }}>{item.rateLabel}: {item.rate}%</p>
                    </div>
                  )}
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        {/* ── 3. État d'avancement par entité ── */}
        <section className="animate-fade-in-up" style={{ animationDelay: '0.19s' }}>
          <h2 className="text-sm font-semibold text-slate-700 mb-3 flex items-center gap-2">
            <Building2 className="w-4 h-4 text-green-500" />
            3. État d&apos;Avancement par Entité
          </h2>
          <Card className="border-0 shadow-md overflow-hidden">
            <CardContent className="p-5">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[10px] text-slate-600 uppercase tracking-wider">
                      <th className="px-3 py-2.5 text-left">Entité</th>
                      <th className="px-3 py-2.5 text-center">Nb AO</th>
                      <th className="px-3 py-2.5 text-center text-blue-500">Ouvert</th>
                      <th className="px-3 py-2.5 text-center text-amber-500">Jugé</th>
                      <th className="px-3 py-2.5 text-center text-green-500">Engagé</th>
                      <th className="px-3 py-2.5 text-center text-red-500">Infruct.</th>
                      <th className="px-3 py-2.5 text-center text-slate-400">Annulé</th>
                      <th className="px-3 py-2.5 text-center text-violet-500">Publié</th>
                      <th className="px-3 py-2.5 text-center text-cyan-500">DAO CE</th>
                      <th className="px-3 py-2.5 text-center text-gray-400">Progr.</th>
                      <th className="px-3 py-2.5 text-right">CP (MDH)</th>
                      <th className="px-3 py-2.5 text-right">CE (MDH)</th>
                      <th className="px-3 py-2.5 text-right">Estimation (MDH)</th>
                      <th className="px-3 py-2.5 text-right">Eng. CP (MDH)</th>
                      <th className="px-3 py-2.5 text-right">Eng. CE (MDH)</th>
                      <th className="px-3 py-2.5 text-right">Eng. Total (MDH)</th>
                      <th className="px-3 py-2.5 text-right">Montant extrait (DH)</th>
                      <th className="px-3 py-2.5 text-center">Taux</th>
                      <th className="px-3 py-2.5 text-center">Taux Eng. CP (%)</th>
                      <th className="px-3 py-2.5 text-center">Taux Eng. CE (%)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(filteredEntityBudget).sort(([,a],[,b]) => b.estimation - a.estimation).map(([name, d]) => {
                      const entityProjects = filtered.filter(p => p.entite === name);
                      const engCP = entityProjects.reduce((s, p) => s + (p.engagementCP || 0), 0);
                      const engCE = entityProjects.reduce((s, p) => s + (p.engagementCE || 0), 0);
                      const engTotal = d.engagement;
                      const rate = d.estimation > 0 ? Math.round((engTotal / d.estimation) * 100) : 0;
                      const accentColor = entityColorMap[name] || '#3b82f6';
                      // AO Ouvert = En cours de jugement + Jugé + Engagé + Infructueux + Annulé
                      const nbOuvert = entityProjects.filter(p => ['En cours de jugement','Jugé','Engagé','Infructueux','Annulé'].includes(p.situationAvancement)).length;
                      const nbJuge = entityProjects.filter(p => p.situationAvancement === 'Jugé' || p.situationAvancement === 'En cours de jugement').length;
                      const nbEngage = entityProjects.filter(p => p.situationAvancement === 'Engagé').length;
                      const nbInfructueux = entityProjects.filter(p => p.situationAvancement === 'Infructueux').length;
                      const nbAnnule = entityProjects.filter(p => p.situationAvancement === 'Annulé').length;
                      // AO Restants
                      const nbPublie = entityProjects.filter(p => p.situationAvancement === 'Publié sur PMP').length;
                      const nbDaoCE = entityProjects.filter(p => p.situationAvancement === 'DAO Envoyé au CE').length;
                      const nbProgrammer = entityProjects.filter(p => p.situationAvancement === 'A programmer').length;
                      return (
                        <tr key={name} className="border-b border-slate-50 hover:bg-slate-50/50 transition-colors">
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-2">
                              <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: accentColor }} />
                              <span className="font-semibold text-slate-700">{name}</span>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-center font-bold text-slate-800">{d.count}</td>
                          <td className="px-3 py-2.5 text-center">{nbOuvert > 0 ? <Badge className="bg-blue-100 text-blue-700 border-0 text-[10px]">{nbOuvert}</Badge> : <span className="text-slate-300">—</span>}</td>
                          <td className="px-3 py-2.5 text-center">{nbJuge > 0 ? <Badge className="bg-amber-100 text-amber-700 border-0 text-[10px]">{nbJuge}</Badge> : <span className="text-slate-300">—</span>}</td>
                          <td className="px-3 py-2.5 text-center">{nbEngage > 0 ? <Badge className="bg-green-100 text-green-700 border-0 text-[10px]">{nbEngage}</Badge> : <span className="text-slate-300">—</span>}</td>
                          <td className="px-3 py-2.5 text-center">{nbInfructueux > 0 ? <Badge className="bg-red-100 text-red-700 border-0 text-[10px]">{nbInfructueux}</Badge> : <span className="text-slate-300">—</span>}</td>
                          <td className="px-3 py-2.5 text-center">{nbAnnule > 0 ? <Badge className="bg-slate-200 text-slate-600 border-0 text-[10px]">{nbAnnule}</Badge> : <span className="text-slate-300">—</span>}</td>
                          <td className="px-3 py-2.5 text-center">{nbPublie > 0 ? <Badge className="bg-violet-100 text-violet-700 border-0 text-[10px]">{nbPublie}</Badge> : <span className="text-slate-300">—</span>}</td>
                          <td className="px-3 py-2.5 text-center">{nbDaoCE > 0 ? <Badge className="bg-cyan-100 text-cyan-700 border-0 text-[10px]">{nbDaoCE}</Badge> : <span className="text-slate-300">—</span>}</td>
                          <td className="px-3 py-2.5 text-center">{nbProgrammer > 0 ? <Badge className="bg-gray-100 text-gray-700 border-0 text-[10px]">{nbProgrammer}</Badge> : <span className="text-slate-300">—</span>}</td>
                          <td className="px-3 py-2.5 text-right text-blue-600">{fmtNum(d.cp)}</td>
                          <td className="px-3 py-2.5 text-right text-cyan-600">{fmtNum(d.ce)}</td>
                          <td className="px-3 py-2.5 text-right text-amber-600">{fmtNum(d.estimation)}</td>
                          <td className="px-3 py-2.5 text-right text-violet-600">{fmtNum(engCP)}</td>
                          <td className="px-3 py-2.5 text-right text-teal-600">{fmtNum(engCE)}</td>
                          <td className="px-3 py-2.5 text-right text-green-600 font-semibold">{fmtNum(engTotal)}</td>
                          <td className="px-3 py-2.5 text-right text-amber-700 font-semibold">{fmtNum(entityProjects.reduce((sum, p) => sum + (p.montantExtrait || 0), 0))}</td>
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-2">
                              <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                                <div className="h-full rounded-full" style={{ width: `${Math.min(100, rate)}%`, backgroundColor: rate >= 50 ? '#16a34a' : rate >= 25 ? '#d97706' : '#dc2626' }} />
                              </div>
                              <span className={`font-bold w-8 text-right text-[10px] ${rate >= 50 ? 'text-green-600' : rate >= 25 ? 'text-amber-600' : 'text-red-600'}`}>{rate}%</span>
                            </div>
                          </td>
                          {tauxEngagementCell(engCP, d.cp)}
                          {tauxEngagementCell(engCE, d.ce)}
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-50 font-semibold">
                      <td className="px-3 py-2.5 text-slate-800">Total</td>
                      <td className="px-3 py-2.5 text-center text-slate-800">{filteredKpis.totalProjects}</td>
                      <td className="px-3 py-2.5 text-center"><Badge className="bg-blue-100 text-blue-700 border-0 text-[10px]">{filtered.filter(p => ['En cours de jugement','Jugé','Engagé','Infructueux','Annulé'].includes(p.situationAvancement)).length}</Badge></td>
                      <td className="px-3 py-2.5 text-center"><Badge className="bg-amber-100 text-amber-700 border-0 text-[10px]">{filtered.filter(p => p.situationAvancement === 'Jugé' || p.situationAvancement === 'En cours de jugement').length}</Badge></td>
                      <td className="px-3 py-2.5 text-center"><Badge className="bg-green-100 text-green-700 border-0 text-[10px]">{filtered.filter(p => p.situationAvancement === 'Engagé').length}</Badge></td>
                      <td className="px-3 py-2.5 text-center"><Badge className="bg-red-100 text-red-700 border-0 text-[10px]">{filtered.filter(p => p.situationAvancement === 'Infructueux').length}</Badge></td>
                      <td className="px-3 py-2.5 text-center"><Badge className="bg-slate-200 text-slate-600 border-0 text-[10px]">{filtered.filter(p => p.situationAvancement === 'Annulé').length}</Badge></td>
                      <td className="px-3 py-2.5 text-center"><Badge className="bg-violet-100 text-violet-700 border-0 text-[10px]">{filtered.filter(p => p.situationAvancement === 'Publié sur PMP').length}</Badge></td>
                      <td className="px-3 py-2.5 text-center"><Badge className="bg-cyan-100 text-cyan-700 border-0 text-[10px]">{filtered.filter(p => p.situationAvancement === 'DAO Envoyé au CE').length}</Badge></td>
                      <td className="px-3 py-2.5 text-center"><Badge className="bg-gray-100 text-gray-700 border-0 text-[10px]">{filtered.filter(p => p.situationAvancement === 'A programmer').length}</Badge></td>
                      <td className="px-3 py-2.5 text-right text-blue-700">{fmtNum(filteredKpis.totalCP)}</td>
                      <td className="px-3 py-2.5 text-right text-cyan-700">{fmtNum(filteredKpis.totalCE)}</td>
                      <td className="px-3 py-2.5 text-right text-amber-700">{fmtNum(filteredKpis.totalEstimation)}</td>
                      <td className="px-3 py-2.5 text-right text-violet-700">{fmtNum(filteredKpis.totalEngagementCP)}</td>
                      <td className="px-3 py-2.5 text-right text-teal-700">{fmtNum(filteredKpis.totalEngagementCE)}</td>
                      <td className="px-3 py-2.5 text-right text-green-700">{fmtNum(filteredKpis.totalEngagement)}</td>
                      <td className="px-3 py-2.5 text-right text-amber-700">{fmtNum(filteredKpis.totalMontantExtrait)}</td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div className="h-full rounded-full" style={{ width: `${Math.min(100, filteredKpis.totalEstimation > 0 ? Math.round(filteredKpis.totalEngagement / filteredKpis.totalEstimation * 100) : 0)}%`, backgroundColor: '#16a34a' }} />
                          </div>
                          <span className="font-bold w-8 text-right text-[10px]">{filteredKpis.totalEstimation > 0 ? Math.round(filteredKpis.totalEngagement / filteredKpis.totalEstimation * 100) : 0}%</span>
                        </div>
                      </td>
                      {tauxEngagementCell(filteredKpis.totalEngagementCP, filteredKpis.totalCP)}
                      {tauxEngagementCell(filteredKpis.totalEngagementCE, filteredKpis.totalCE)}
                    </tr>
                  </tfoot>
                </table>
              </div>
            </CardContent>
          </Card>

          {/* ── Analyse par Entité — Vue Progression Améliorée ── */}
          <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-4">
            {Object.entries(filteredEntityBudget).sort(([,a],[,b]) => b.estimation - a.estimation).map(([name, d]) => {
              const accentColor = entityColorMap[name] || '#3b82f6';
              const engCP = filtered.filter(p => p.entite === name).reduce((s, p) => s + (p.engagementCP || 0), 0);
              const engCE = filtered.filter(p => p.entite === name).reduce((s, p) => s + (p.engagementCE || 0), 0);
              const engTotal = d.engagement;
              const tauxEngagement = d.estimation > 0 ? Math.round((engTotal / d.estimation) * 100) : 0;
              const tauxCP = d.cp > 0 ? Math.round((engCP / d.cp) * 100) : 0;
              const tauxCE = d.ce > 0 ? Math.round((engCE / d.ce) * 100) : 0;
              const entityProjects = filtered.filter(p => p.entite === name);
              const nbOuvert = entityProjects.filter(p => ['En cours de jugement','Jugé','Engagé','Infructueux','Annulé'].includes(p.situationAvancement)).length;
              const nbJuge = entityProjects.filter(p => p.situationAvancement === 'Jugé' || p.situationAvancement === 'En cours de jugement').length;
              const nbEngage = entityProjects.filter(p => p.situationAvancement === 'Engagé').length;
              const nbInfructueux = entityProjects.filter(p => p.situationAvancement === 'Infructueux').length;
              const nbAnnule = entityProjects.filter(p => p.situationAvancement === 'Annulé').length;
              const nbPublie = entityProjects.filter(p => p.situationAvancement === 'Publié sur PMP').length;
              const nbDaoCE = entityProjects.filter(p => p.situationAvancement === 'DAO Envoyé au CE').length;
              const nbProgrammer = entityProjects.filter(p => p.situationAvancement === 'A programmer').length;
              const total = d.count || 1;
              const aoStatusItems = [
                { label: 'Ouvert', count: nbOuvert, color: '#3b82f6', icon: <CalendarDays className="w-3 h-3" /> },
                { label: 'Jugé', count: nbJuge, color: '#d97706', icon: <Scale className="w-3 h-3" /> },
                { label: 'Engagé', count: nbEngage, color: '#16a34a', icon: <CheckCircle2 className="w-3 h-3" /> },
                { label: 'Infruct.', count: nbInfructueux, color: '#dc2626', icon: <XCircle className="w-3 h-3" /> },
                { label: 'Annulé', count: nbAnnule, color: '#64748b', icon: <Ban className="w-3 h-3" /> },
                { label: 'Publié sur PMP', count: nbPublie, color: '#7c3aed', icon: <Megaphone className="w-3 h-3" /> },
                { label: 'DAO CE', count: nbDaoCE, color: '#0891b2', icon: <Send className="w-3 h-3" /> },
                { label: 'Progr.', count: nbProgrammer, color: '#6b7280', icon: <ListTodo className="w-3 h-3" /> },
              ];
              return (
                <Card key={name} className="border-0 shadow-sm hover:shadow-lg transition-all duration-300 overflow-hidden group" style={{ borderTop: `3px solid ${accentColor}` }}>
                  <CardContent className="p-4">
                    {/* ── Header ── */}
                    <div className="flex items-center justify-between mb-3">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-lg flex items-center justify-center text-white text-xs font-bold shrink-0" style={{ backgroundColor: accentColor }}>
                          {name.substring(0,2).toUpperCase()}
                        </div>
                        <div>
                          <span className="font-bold text-slate-800 text-sm block leading-tight">{name}</span>
                          <span className="text-[10px] text-slate-400">{d.count} AO · {fmtMDH(d.estimation)}</span>
                        </div>
                      </div>
                      <div className={`px-2 py-1 rounded-md text-[10px] font-bold ${tauxEngagement >= 50 ? 'bg-green-50 text-green-700' : tauxEngagement >= 25 ? 'bg-amber-50 text-amber-700' : 'bg-red-50 text-red-700'}`}>
                        {tauxEngagement}%
                      </div>
                    </div>

                    {/* ── Stacked AO Status Bar ── */}
                    <div className="mb-3">
                      <div className="flex items-center justify-between text-[9px] text-slate-400 mb-1">
                        <span>Répartition des AO</span>
                        <span>{d.count} au total</span>
                      </div>
                      <div className="h-3 bg-slate-100 rounded-full overflow-hidden flex">
                        {aoStatusItems.filter(s => s.count > 0).map((s, i) => (
                          <div
                            key={s.label}
                            className="h-full transition-all duration-700 first:rounded-l-full last:rounded-r-full"
                            style={{ width: `${(s.count / total) * 100}%`, backgroundColor: s.color, minWidth: s.count > 0 ? '4px' : '0' }}
                            title={`${s.label}: ${s.count} (${Math.round(s.count / total * 100)}%)`}
                          />
                        ))}
                      </div>
                      <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-1.5">
                        {aoStatusItems.filter(s => s.count > 0).map(s => (
                          <span key={s.label} className="flex items-center gap-1 text-[9px]">
                            <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
                            <span className="text-slate-500">{s.label}</span>
                            <span className="font-semibold text-slate-700">{s.count}</span>
                          </span>
                        ))}
                      </div>
                    </div>

                    {/* ── Financial KPIs Grid ── */}
                    <div className="grid grid-cols-3 gap-2 mb-3">
                      <div className="bg-blue-50/70 rounded-lg px-2 py-1.5 text-center">
                        <p className="text-[8px] text-blue-400 uppercase tracking-wider font-medium">CP</p>
                        <p className="text-xs font-bold text-blue-700 leading-tight">{fmtNum(d.cp)}</p>
                        <p className="text-[9px] text-blue-500 font-semibold">{tauxCP}% eng.</p>
                      </div>
                      <div className="bg-cyan-50/70 rounded-lg px-2 py-1.5 text-center">
                        <p className="text-[8px] text-cyan-400 uppercase tracking-wider font-medium">CE</p>
                        <p className="text-xs font-bold text-cyan-700 leading-tight">{fmtNum(d.ce)}</p>
                        <p className="text-[9px] text-cyan-500 font-semibold">{tauxCE}% eng.</p>
                      </div>
                      <div className="bg-amber-50/70 rounded-lg px-2 py-1.5 text-center">
                        <p className="text-[8px] text-amber-400 uppercase tracking-wider font-medium">Estim.</p>
                        <p className="text-xs font-bold text-amber-700 leading-tight">{fmtNum(d.estimation)}</p>
                        <p className="text-[9px] text-amber-500 font-semibold">{tauxEngagement}% eng.</p>
                      </div>
                    </div>

                    {/* ── Engagement Progress ── */}
                    <div className="space-y-2 mb-3">
                      {/* Engagement CP */}
                      <div>
                        <div className="flex items-center justify-between text-[10px] mb-0.5">
                          <span className="text-slate-500 font-medium flex items-center gap-1"><Wallet className="w-3 h-3 text-blue-400" /> Eng. CP</span>
                          <span className="font-bold text-blue-700">{fmtNum(engCP)} <span className="text-slate-400 font-normal">/ {fmtNum(d.cp)}</span></span>
                        </div>
                        <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div className="h-full rounded-full transition-all duration-700" style={{ width: `${Math.min(100, tauxCP)}%`, backgroundColor: tauxCP >= 50 ? '#16a34a' : tauxCP >= 25 ? '#d97706' : '#dc2626' }} />
                        </div>
                      </div>
                      {/* Engagement CE */}
                      <div>
                        <div className="flex items-center justify-between text-[10px] mb-0.5">
                          <span className="text-slate-500 font-medium flex items-center gap-1"><Shield className="w-3 h-3 text-cyan-400" /> Eng. CE</span>
                          <span className="font-bold text-cyan-700">{fmtNum(engCE)} <span className="text-slate-400 font-normal">/ {fmtNum(d.ce)}</span></span>
                        </div>
                        <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div className="h-full rounded-full transition-all duration-700" style={{ width: `${Math.min(100, tauxCE)}%`, backgroundColor: tauxCE >= 50 ? '#16a34a' : tauxCE >= 25 ? '#d97706' : '#dc2626' }} />
                        </div>
                      </div>
                      {/* Engagement Total */}
                      <div>
                        <div className="flex items-center justify-between text-[10px] mb-0.5">
                          <span className="text-slate-500 font-medium flex items-center gap-1"><DollarSign className="w-3 h-3 text-amber-400" /> Eng. Total</span>
                          <span className="font-bold text-green-700">{fmtNum(engTotal)} <span className="text-slate-400 font-normal">/ {fmtNum(d.estimation)}</span></span>
                        </div>
                        <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div className="h-full rounded-full transition-all duration-700" style={{ width: `${Math.min(100, tauxEngagement)}%`, backgroundColor: tauxEngagement >= 50 ? '#16a34a' : tauxEngagement >= 25 ? '#d97706' : '#dc2626' }} />
                        </div>
                      </div>
                    </div>

                    {/* ── AO Status Badges Grid ── */}
                    <div className="border-t border-slate-100 pt-2">
                      <p className="text-[9px] text-slate-400 uppercase tracking-wider font-semibold mb-1.5">Détail statuts AO</p>
                      <div className="grid grid-cols-4 gap-1">
                        {aoStatusItems.map(item => (
                          <div key={item.label} className={`rounded-md px-1.5 py-1 text-center ${item.count > 0 ? 'bg-slate-50' : 'bg-transparent'}`}>
                            <div className="flex items-center justify-center gap-0.5 mb-0.5">
                              <span style={{ color: item.count > 0 ? item.color : '#cbd5e1' }}>{item.icon}</span>
                            </div>
                            <p className={`text-xs font-bold leading-none ${item.count > 0 ? 'text-slate-800' : 'text-slate-300'}`}>{item.count}</p>
                            <p className="text-[8px] text-slate-400 leading-tight mt-0.5">{item.label}</p>
                            {item.count > 0 && <p className="text-[8px] font-semibold leading-tight" style={{ color: item.color }}>{Math.round(item.count / total * 100)}%</p>}
                          </div>
                        ))}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </section>

        {/* ── 4. État d'avancement par type ── */}
        <section className="animate-fade-in-up" style={{ animationDelay: '0.22s' }}>
          <h2 className="text-sm font-semibold text-slate-700 mb-3 flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-amber-500" />
            4. État d&apos;Avancement par Type
          </h2>
          <Card className="border-0 shadow-md overflow-hidden">
            <CardContent className="p-5">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[10px] text-slate-600 uppercase tracking-wider">
                      <th className="px-3 py-2.5 text-left">Type</th>
                      <th className="px-3 py-2.5 text-center">Nb AO</th>
                      {aoIndicatorHeaders()}
                      <th className="px-3 py-2.5 text-right">CP (MDH)</th>
                      <th className="px-3 py-2.5 text-right">CE (MDH)</th>
                      <th className="px-3 py-2.5 text-right">Estimation (MDH)</th>
                      <th className="px-3 py-2.5 text-right">Eng. CP (MDH)</th>
                      <th className="px-3 py-2.5 text-right">Eng. CE (MDH)</th>
                      <th className="px-3 py-2.5 text-right">Eng. Total (MDH)</th>
                      <th className="px-3 py-2.5 text-right">Montant extrait (DH)</th>
                      <th className="px-3 py-2.5 text-center">Taux</th>
                      <th className="px-3 py-2.5 text-center">Taux Eng. CP (%)</th>
                      <th className="px-3 py-2.5 text-center">Taux Eng. CE (%)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(filteredTypeBudget).sort(([,a],[,b]) => b.estimation - a.estimation).map(([name, d]) => {
                      const rowProjects = filtered.filter(p => p.typeBudget === name);
                      const ind = computeAOIndicators(rowProjects);
                      const engTotal = d.engagement;
                      const rate = d.estimation > 0 ? Math.round((engTotal / d.estimation) * 100) : 0;
                      return (
                        <tr key={name} className="border-b border-slate-50 hover:bg-slate-50/50 transition-colors">
                          <td className="px-3 py-2.5 font-semibold text-slate-700">{name}</td>
                          <td className="px-3 py-2.5 text-center font-bold text-slate-800">{d.count}</td>
                          {aoIndicatorCells(ind)}
                          <td className="px-3 py-2.5 text-right text-blue-600">{fmtNum(d.cp)}</td>
                          <td className="px-3 py-2.5 text-right text-cyan-600">{fmtNum(d.ce)}</td>
                          <td className="px-3 py-2.5 text-right text-amber-600">{fmtNum(d.estimation)}</td>
                          <td className="px-3 py-2.5 text-right text-violet-600">{fmtNum(ind.engCP)}</td>
                          <td className="px-3 py-2.5 text-right text-teal-600">{fmtNum(ind.engCE)}</td>
                          <td className="px-3 py-2.5 text-right text-green-600 font-semibold">{fmtNum(engTotal)}</td>
                          <td className="px-3 py-2.5 text-right text-amber-700 font-semibold">{fmtNum(rowProjects.reduce((sum, p) => sum + (p.montantExtrait || 0), 0))}</td>
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-2">
                              <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                                <div className="h-full rounded-full" style={{ width: `${Math.min(100, rate)}%`, backgroundColor: rate >= 50 ? '#16a34a' : rate >= 25 ? '#d97706' : '#dc2626' }} />
                              </div>
                              <span className={`font-bold w-8 text-right text-[10px] ${rate >= 50 ? 'text-green-600' : rate >= 25 ? 'text-amber-600' : 'text-red-600'}`}>{rate}%</span>
                            </div>
                          </td>
                          {tauxEngagementCell(ind.engCP, d.cp)}
                          {tauxEngagementCell(ind.engCE, d.ce)}
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-50 font-semibold">
                      <td className="px-3 py-2.5 text-slate-800">Total</td>
                      <td className="px-3 py-2.5 text-center text-slate-800">{filteredKpis.totalProjects}</td>
                      {aoIndicatorCells(computeAOIndicators(filtered))}
                      <td className="px-3 py-2.5 text-right text-blue-700">{fmtNum(filteredKpis.totalCP)}</td>
                      <td className="px-3 py-2.5 text-right text-cyan-700">{fmtNum(filteredKpis.totalCE)}</td>
                      <td className="px-3 py-2.5 text-right text-amber-700">{fmtNum(filteredKpis.totalEstimation)}</td>
                      <td className="px-3 py-2.5 text-right text-violet-700">{fmtNum(filteredKpis.totalEngagementCP)}</td>
                      <td className="px-3 py-2.5 text-right text-teal-700">{fmtNum(filteredKpis.totalEngagementCE)}</td>
                      <td className="px-3 py-2.5 text-right text-green-700">{fmtNum(filteredKpis.totalEngagement)}</td>
                      <td className="px-3 py-2.5 text-right text-amber-700">{fmtNum(filteredKpis.totalMontantExtrait)}</td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div className="h-full rounded-full" style={{ width: `${Math.min(100, filteredKpis.totalEstimation > 0 ? Math.round(filteredKpis.totalEngagement / filteredKpis.totalEstimation * 100) : 0)}%`, backgroundColor: '#16a34a' }} />
                          </div>
                          <span className="font-bold w-8 text-right text-[10px]">{filteredKpis.totalEstimation > 0 ? Math.round(filteredKpis.totalEngagement / filteredKpis.totalEstimation * 100) : 0}%</span>
                        </div>
                      </td>
                      {tauxEngagementCell(filteredKpis.totalEngagementCP, filteredKpis.totalCP)}
                      {tauxEngagementCell(filteredKpis.totalEngagementCE, filteredKpis.totalCE)}
                    </tr>
                  </tfoot>
                </table>
              </div>
            </CardContent>
          </Card>
        </section>

        {/* ── 5. État d'avancement par programme ── */}
        <section className="animate-fade-in-up" style={{ animationDelay: '0.25s' }}>
          <h2 className="text-sm font-semibold text-slate-700 mb-3 flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-violet-500" />
            5. État d&apos;Avancement par Programme
          </h2>
          <Card className="border-0 shadow-md overflow-hidden">
            <CardContent className="p-5">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[10px] text-slate-600 uppercase tracking-wider">
                      <th className="px-3 py-2.5 text-left">Programme</th>
                      <th className="px-3 py-2.5 text-center">Nb AO</th>
                      {aoIndicatorHeaders()}
                      <th className="px-3 py-2.5 text-right">CP (MDH)</th>
                      <th className="px-3 py-2.5 text-right">CE (MDH)</th>
                      <th className="px-3 py-2.5 text-right">Estimation (MDH)</th>
                      <th className="px-3 py-2.5 text-right">Eng. CP (MDH)</th>
                      <th className="px-3 py-2.5 text-right">Eng. CE (MDH)</th>
                      <th className="px-3 py-2.5 text-right">Eng. Total (MDH)</th>
                      <th className="px-3 py-2.5 text-right">Montant extrait (DH)</th>
                      <th className="px-3 py-2.5 text-center">Taux</th>
                      <th className="px-3 py-2.5 text-center">Taux Eng. CP (%)</th>
                      <th className="px-3 py-2.5 text-center">Taux Eng. CE (%)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(filteredProgrammeBudget).sort(([,a],[,b]) => b.estimation - a.estimation).map(([name, d]) => {
                      const rowProjects = filtered.filter(p => p.programme === name);
                      const ind = computeAOIndicators(rowProjects);
                      const engTotal = d.engagement;
                      const rate = d.estimation > 0 ? Math.round((engTotal / d.estimation) * 100) : 0;
                      return (
                        <tr key={name} className="border-b border-slate-50 hover:bg-slate-50/50 transition-colors">
                          <td className="px-3 py-2.5 font-semibold text-slate-700">{name}</td>
                          <td className="px-3 py-2.5 text-center font-bold text-slate-800">{d.count}</td>
                          {aoIndicatorCells(ind)}
                          <td className="px-3 py-2.5 text-right text-blue-600">{fmtNum(d.cp)}</td>
                          <td className="px-3 py-2.5 text-right text-cyan-600">{fmtNum(d.ce)}</td>
                          <td className="px-3 py-2.5 text-right text-amber-600">{fmtNum(d.estimation)}</td>
                          <td className="px-3 py-2.5 text-right text-violet-600">{fmtNum(ind.engCP)}</td>
                          <td className="px-3 py-2.5 text-right text-teal-600">{fmtNum(ind.engCE)}</td>
                          <td className="px-3 py-2.5 text-right text-green-600 font-semibold">{fmtNum(engTotal)}</td>
                          <td className="px-3 py-2.5 text-right text-amber-700 font-semibold">{fmtNum(rowProjects.reduce((sum, p) => sum + (p.montantExtrait || 0), 0))}</td>
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-2">
                              <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                                <div className="h-full rounded-full" style={{ width: `${Math.min(100, rate)}%`, backgroundColor: rate >= 50 ? '#16a34a' : rate >= 25 ? '#d97706' : '#dc2626' }} />
                              </div>
                              <span className={`font-bold w-8 text-right text-[10px] ${rate >= 50 ? 'text-green-600' : rate >= 25 ? 'text-amber-600' : 'text-red-600'}`}>{rate}%</span>
                            </div>
                          </td>
                          {tauxEngagementCell(ind.engCP, d.cp)}
                          {tauxEngagementCell(ind.engCE, d.ce)}
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-50 font-semibold">
                      <td className="px-3 py-2.5 text-slate-800">Total</td>
                      <td className="px-3 py-2.5 text-center text-slate-800">{filteredKpis.totalProjects}</td>
                      {aoIndicatorCells(computeAOIndicators(filtered))}
                      <td className="px-3 py-2.5 text-right text-blue-700">{fmtNum(filteredKpis.totalCP)}</td>
                      <td className="px-3 py-2.5 text-right text-cyan-700">{fmtNum(filteredKpis.totalCE)}</td>
                      <td className="px-3 py-2.5 text-right text-amber-700">{fmtNum(filteredKpis.totalEstimation)}</td>
                      <td className="px-3 py-2.5 text-right text-violet-700">{fmtNum(filteredKpis.totalEngagementCP)}</td>
                      <td className="px-3 py-2.5 text-right text-teal-700">{fmtNum(filteredKpis.totalEngagementCE)}</td>
                      <td className="px-3 py-2.5 text-right text-green-700">{fmtNum(filteredKpis.totalEngagement)}</td>
                      <td className="px-3 py-2.5 text-right text-amber-700">{fmtNum(filteredKpis.totalMontantExtrait)}</td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div className="h-full rounded-full" style={{ width: `${Math.min(100, filteredKpis.totalEstimation > 0 ? Math.round(filteredKpis.totalEngagement / filteredKpis.totalEstimation * 100) : 0)}%`, backgroundColor: '#16a34a' }} />
                          </div>
                          <span className="font-bold w-8 text-right text-[10px]">{filteredKpis.totalEstimation > 0 ? Math.round(filteredKpis.totalEngagement / filteredKpis.totalEstimation * 100) : 0}%</span>
                        </div>
                      </td>
                      {tauxEngagementCell(filteredKpis.totalEngagementCP, filteredKpis.totalCP)}
                      {tauxEngagementCell(filteredKpis.totalEngagementCE, filteredKpis.totalCE)}
                    </tr>
                  </tfoot>
                </table>
              </div>
            </CardContent>
          </Card>
        </section>

        {/* ── 6. Analyse par Source de Financement ── */}
        <section className="animate-fade-in-up" style={{ animationDelay: '0.28s' }}>
          <h2 className="text-sm font-semibold text-slate-700 mb-3 flex items-center gap-2">
            <Wallet className="w-4 h-4 text-emerald-500" />
            6. Analyse par Source de Financement
          </h2>
          <Card className="border-0 shadow-md overflow-hidden">
            <CardContent className="p-5">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[10px] text-slate-600 uppercase tracking-wider">
                      <th className="px-3 py-2.5 text-left">Source de Financement</th>
                      <th className="px-3 py-2.5 text-center">Nb AO</th>
                      {aoIndicatorHeaders()}
                      <th className="px-3 py-2.5 text-right">CP (MDH)</th>
                      <th className="px-3 py-2.5 text-right">CE (MDH)</th>
                      <th className="px-3 py-2.5 text-right">Estimation (MDH)</th>
                      <th className="px-3 py-2.5 text-right">Eng. CP (MDH)</th>
                      <th className="px-3 py-2.5 text-right">Eng. CE (MDH)</th>
                      <th className="px-3 py-2.5 text-right">Eng. Total (MDH)</th>
                      <th className="px-3 py-2.5 text-right">Montant extrait (DH)</th>
                      <th className="px-3 py-2.5 text-center">Taux</th>
                      <th className="px-3 py-2.5 text-center">Taux Eng. CP (%)</th>
                      <th className="px-3 py-2.5 text-center">Taux Eng. CE (%)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(filteredSourceBudget).sort(([,a],[,b]) => b.estimation - a.estimation).map(([name, d]) => {
                      const rowProjects = filtered.filter(p => p.sourceFinancement === name);
                      const ind = computeAOIndicators(rowProjects);
                      const engTotal = d.engagement;
                      const rate = d.estimation > 0 ? Math.round((engTotal / d.estimation) * 100) : 0;
                      return (
                        <tr key={name} className="border-b border-slate-50 hover:bg-slate-50/50 transition-colors">
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-2">
                              <Wallet className="w-3.5 h-3.5 text-emerald-400" />
                              <span className="font-semibold text-slate-700">{name}</span>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-center font-bold text-slate-800">{d.count}</td>
                          {aoIndicatorCells(ind)}
                          <td className="px-3 py-2.5 text-right text-blue-600">{fmtNum(d.cp)}</td>
                          <td className="px-3 py-2.5 text-right text-cyan-600">{fmtNum(d.ce)}</td>
                          <td className="px-3 py-2.5 text-right text-amber-600">{fmtNum(d.estimation)}</td>
                          <td className="px-3 py-2.5 text-right text-violet-600">{fmtNum(ind.engCP)}</td>
                          <td className="px-3 py-2.5 text-right text-teal-600">{fmtNum(ind.engCE)}</td>
                          <td className="px-3 py-2.5 text-right text-green-600 font-semibold">{fmtNum(engTotal)}</td>
                          <td className="px-3 py-2.5 text-right text-amber-700 font-semibold">{fmtNum(rowProjects.reduce((sum, p) => sum + (p.montantExtrait || 0), 0))}</td>
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-2">
                              <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                                <div className="h-full rounded-full" style={{ width: `${Math.min(100, rate)}%`, backgroundColor: rate >= 50 ? '#16a34a' : rate >= 25 ? '#d97706' : '#dc2626' }} />
                              </div>
                              <span className={`font-bold w-8 text-right text-[10px] ${rate >= 50 ? 'text-green-600' : rate >= 25 ? 'text-amber-600' : 'text-red-600'}`}>{rate}%</span>
                            </div>
                          </td>
                          {tauxEngagementCell(ind.engCP, d.cp)}
                          {tauxEngagementCell(ind.engCE, d.ce)}
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-50 font-semibold">
                      <td className="px-3 py-2.5 text-slate-800">Total</td>
                      <td className="px-3 py-2.5 text-center text-slate-800">{filteredKpis.totalProjects}</td>
                      {aoIndicatorCells(computeAOIndicators(filtered))}
                      <td className="px-3 py-2.5 text-right text-blue-700">{fmtNum(filteredKpis.totalCP)}</td>
                      <td className="px-3 py-2.5 text-right text-cyan-700">{fmtNum(filteredKpis.totalCE)}</td>
                      <td className="px-3 py-2.5 text-right text-amber-700">{fmtNum(filteredKpis.totalEstimation)}</td>
                      <td className="px-3 py-2.5 text-right text-violet-700">{fmtNum(filteredKpis.totalEngagementCP)}</td>
                      <td className="px-3 py-2.5 text-right text-teal-700">{fmtNum(filteredKpis.totalEngagementCE)}</td>
                      <td className="px-3 py-2.5 text-right text-green-700">{fmtNum(filteredKpis.totalEngagement)}</td>
                      <td className="px-3 py-2.5 text-right text-amber-700">{fmtNum(filteredKpis.totalMontantExtrait)}</td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div className="h-full rounded-full" style={{ width: `${Math.min(100, filteredKpis.totalEstimation > 0 ? Math.round(filteredKpis.totalEngagement / filteredKpis.totalEstimation * 100) : 0)}%`, backgroundColor: '#16a34a' }} />
                          </div>
                          <span className="font-bold w-8 text-right text-[10px]">{filteredKpis.totalEstimation > 0 ? Math.round(filteredKpis.totalEngagement / filteredKpis.totalEstimation * 100) : 0}%</span>
                        </div>
                      </td>
                      {tauxEngagementCell(filteredKpis.totalEngagementCP, filteredKpis.totalCP)}
                      {tauxEngagementCell(filteredKpis.totalEngagementCE, filteredKpis.totalCE)}
                    </tr>
                  </tfoot>
                </table>
              </div>
            </CardContent>
          </Card>
        </section>

        {/* ── 7. Analyse par Projet ── */}
        <section className="animate-fade-in-up" style={{ animationDelay: '0.31s' }}>
          <h2 className="text-sm font-semibold text-slate-700 mb-3 flex items-center gap-2">
            <Building2 className="w-4 h-4 text-blue-500" />
            7. Analyse par Projet
          </h2>
          <Card className="border-0 shadow-md overflow-hidden">
            <CardContent className="p-5">
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[10px] text-slate-600 uppercase tracking-wider">
                      <th className="px-3 py-2.5 text-left">Projet</th>
                      <th className="px-3 py-2.5 text-center">Nb AO</th>
                      {aoIndicatorHeaders()}
                      <th className="px-3 py-2.5 text-right">CP (MDH)</th>
                      <th className="px-3 py-2.5 text-right">CE (MDH)</th>
                      <th className="px-3 py-2.5 text-right">Estimation (MDH)</th>
                      <th className="px-3 py-2.5 text-right">Eng. CP (MDH)</th>
                      <th className="px-3 py-2.5 text-right">Eng. CE (MDH)</th>
                      <th className="px-3 py-2.5 text-right">Eng. Total (MDH)</th>
                      <th className="px-3 py-2.5 text-right">Montant extrait (DH)</th>
                      <th className="px-3 py-2.5 text-center">Taux</th>
                      <th className="px-3 py-2.5 text-center">Taux Eng. CP (%)</th>
                      <th className="px-3 py-2.5 text-center">Taux Eng. CE (%)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(filteredProjetBudget).sort(([,a],[,b]) => b.estimation - a.estimation).map(([name, d]) => {
                      const rowProjects = filtered.filter(p => p.projet === name);
                      const ind = computeAOIndicators(rowProjects);
                      const engTotal = d.engagement;
                      const rate = d.estimation > 0 ? Math.round((engTotal / d.estimation) * 100) : 0;
                      return (
                        <tr key={name} className="border-b border-slate-50 hover:bg-slate-50/50 transition-colors">
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-2">
                              <Building2 className="w-3.5 h-3.5 text-blue-400" />
                              <span className="font-semibold text-slate-700">{name}</span>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-center font-bold text-slate-800">{d.count}</td>
                          {aoIndicatorCells(ind)}
                          <td className="px-3 py-2.5 text-right text-blue-600">{fmtNum(d.cp)}</td>
                          <td className="px-3 py-2.5 text-right text-cyan-600">{fmtNum(d.ce)}</td>
                          <td className="px-3 py-2.5 text-right text-amber-600">{fmtNum(d.estimation)}</td>
                          <td className="px-3 py-2.5 text-right text-violet-600">{fmtNum(ind.engCP)}</td>
                          <td className="px-3 py-2.5 text-right text-teal-600">{fmtNum(ind.engCE)}</td>
                          <td className="px-3 py-2.5 text-right text-green-600 font-semibold">{fmtNum(engTotal)}</td>
                          <td className="px-3 py-2.5 text-right text-amber-700 font-semibold">{fmtNum(rowProjects.reduce((sum, p) => sum + (p.montantExtrait || 0), 0))}</td>
                          <td className="px-3 py-2.5">
                            <div className="flex items-center gap-2">
                              <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                                <div className="h-full rounded-full" style={{ width: `${Math.min(100, rate)}%`, backgroundColor: rate >= 50 ? '#16a34a' : rate >= 25 ? '#d97706' : '#dc2626' }} />
                              </div>
                              <span className={`font-bold w-8 text-right text-[10px] ${rate >= 50 ? 'text-green-600' : rate >= 25 ? 'text-amber-600' : 'text-red-600'}`}>{rate}%</span>
                            </div>
                          </td>
                          {tauxEngagementCell(ind.engCP, d.cp)}
                          {tauxEngagementCell(ind.engCE, d.ce)}
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-50 font-semibold">
                      <td className="px-3 py-2.5 text-slate-800">Total</td>
                      <td className="px-3 py-2.5 text-center text-slate-800">{filteredKpis.totalProjects}</td>
                      {aoIndicatorCells(computeAOIndicators(filtered))}
                      <td className="px-3 py-2.5 text-right text-blue-700">{fmtNum(filteredKpis.totalCP)}</td>
                      <td className="px-3 py-2.5 text-right text-cyan-700">{fmtNum(filteredKpis.totalCE)}</td>
                      <td className="px-3 py-2.5 text-right text-amber-700">{fmtNum(filteredKpis.totalEstimation)}</td>
                      <td className="px-3 py-2.5 text-right text-violet-700">{fmtNum(filteredKpis.totalEngagementCP)}</td>
                      <td className="px-3 py-2.5 text-right text-teal-700">{fmtNum(filteredKpis.totalEngagementCE)}</td>
                      <td className="px-3 py-2.5 text-right text-green-700">{fmtNum(filteredKpis.totalEngagement)}</td>
                      <td className="px-3 py-2.5 text-right text-amber-700">{fmtNum(filteredKpis.totalMontantExtrait)}</td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div className="h-full rounded-full" style={{ width: `${Math.min(100, filteredKpis.totalEstimation > 0 ? Math.round(filteredKpis.totalEngagement / filteredKpis.totalEstimation * 100) : 0)}%`, backgroundColor: '#16a34a' }} />
                          </div>
                          <span className="font-bold w-8 text-right text-[10px]">{filteredKpis.totalEstimation > 0 ? Math.round(filteredKpis.totalEngagement / filteredKpis.totalEstimation * 100) : 0}%</span>
                        </div>
                      </td>
                      {tauxEngagementCell(filteredKpis.totalEngagementCP, filteredKpis.totalCP)}
                      {tauxEngagementCell(filteredKpis.totalEngagementCE, filteredKpis.totalCE)}
                    </tr>
                  </tfoot>
                </table>
              </div>
            </CardContent>
          </Card>
        </section>

        {/* ── Footer ── */}
        <footer className="text-center text-xs text-slate-400 pb-6 pt-2 space-y-1">
          <p>Vue d'ensemble PPM {selectedYear} — ORMVA du Gharb</p>
          {data.fileChecksum && (
            <p className="text-[10px] text-slate-300">
              Checksum : {data.fileChecksum.substring(0, 12)}... · Sync auto : {autoRefresh ? 'ON (5s)' : 'OFF'} · Base de données : {data.dataSaved ? 'SQLite ✓' : 'Non synchronisée'}
            </p>
          )}
        </footer>
        </div>
        </div>
        )}
        </main>

      {/* ── Soumissionnaire Detail Full-Screen View ── */}
      {showSoumModal && selectedSoumProjet && (
        <div className="fixed inset-0 z-50 bg-slate-50 animate-fade-in-up" style={{ animationDuration: '0.2s' }}>
          {/* Full-Page Header */}
          <div className="bg-gradient-to-r from-indigo-600 to-violet-600 px-6 py-5 text-white">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-white/20 flex items-center justify-center">
                  <Users className="w-6 h-6" />
                </div>
                <div>
                  {(() => {
                    const ppmP = findPPMForSoum(data?.projects, selectedSoumProjet.numAO, selectedSoumProjet.entite);
                    const displayNumAO = ppmP?.numAO ? `${ppmP.numAO}/${selectedSoumProjet.numAOComplet.split('/').slice(1).join('/')}` : selectedSoumProjet.numAOComplet;
                    return (
                      <h3 className="text-xl font-bold flex items-center gap-2" title={exAOTitle(ppmP?.numAO || selectedSoumProjet.numAOComplet)}>
                        Soumissionnaires — {displayNumAO}
                        {(ppmP?.numAO && String(ppmP.numAO).includes('ex') || selectedSoumProjet.numAOComplet.includes('ex')) && <span className="text-sm opacity-70 cursor-help">↻</span>}
                      </h3>
                    );
                  })()}
                  <p className="text-sm text-indigo-200 mt-1">{selectedSoumProjet.objetAO}</p>
                </div>
              </div>
              <button onClick={() => setShowSoumModal(false)} className="h-9 px-4 rounded-lg bg-white/20 hover:bg-white/30 flex items-center justify-center gap-2 transition-colors text-sm font-medium">
                <X className="w-4 h-4" /> Fermer
              </button>
            </div>
            <div className="flex items-center gap-4 mt-3">
              <Badge className="bg-white/20 text-white border-0 text-xs">
                <Users className="w-3 h-3 mr-1" /> {selectedSoumProjet.nbSoumissionnairesUniques} soumissionnaire(s)
              </Badge>
              <Badge className="bg-white/20 text-white border-0 text-xs">
                <Building2 className="w-3 h-3 mr-1" /> {selectedSoumProjet.entite}
              </Badge>
              <Badge className="bg-white/20 text-white border-0 text-xs">
                <FileText className="w-3 h-3 mr-1" /> {(() => { const ppmP = findPPMForSoum(data?.projects, selectedSoumProjet.numAO, selectedSoumProjet.entite); return ppmP?.numAO ? `${ppmP.numAO}/${selectedSoumProjet.numAOComplet.split('/').slice(1).join('/')}` : selectedSoumProjet.numAOComplet; })()}
              </Badge>
              {(() => {
                const ppmP = findPPMForSoum(data?.projects, selectedSoumProjet.numAO, selectedSoumProjet.entite);
                return ppmP ? (
                  <>
                    {ppmP.dateJugement && (
                      <Badge className="bg-white/20 text-white border-0 text-xs">
                        <CalendarDays className="w-3 h-3 mr-1" /> Jugé le {new Date(ppmP.dateJugement).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' })}
                      </Badge>
                    )}
                    {ppmP.attributaire && (
                      <Badge className="bg-green-400/30 text-white border-0 text-xs">
                        <CheckCircle2 className="w-3 h-3 mr-1" /> {ppmP.attributaire}
                      </Badge>
                    )}
                    {ppmP.numMarche && (
                      <Badge className="bg-white/20 text-white border-0 text-xs font-mono">
                        <FileText className="w-3 h-3 mr-1" /> {ppmP.numMarche}
                      </Badge>
                    )}
                    {ppmP.situationAvancement && (
                      <Badge className="bg-white/20 text-white border-0 text-xs">
                        {statusIcon[ppmP.situationAvancement]}
                        <span className="ml-1">{ppmP.situationAvancement}</span>
                      </Badge>
                    )}
                  </>
                ) : null;
              })()}
            </div>
          </div>

          {/* Full-Page Body */}
          <div className="overflow-y-auto p-6 space-y-6" style={{ height: 'calc(100vh - 120px)' }}>
            {/* KPI summary for this project */}
            {(() => {
              const { admis, ecarts, enAttente, reportee: nbReportee, annule: nbAnnule } = countUniqueByDecision(selectedSoumProjet.soumissionnaires);
              const tauxAdm = selectedSoumProjet.nbSoumissionnairesUniques > 0 ? Math.round(admis / selectedSoumProjet.nbSoumissionnairesUniques * 100) : 0;
              const tauxEcart = selectedSoumProjet.nbSoumissionnairesUniques > 0 ? Math.round(ecarts / selectedSoumProjet.nbSoumissionnairesUniques * 100) : 0;
              const tauxEnAttente = selectedSoumProjet.nbSoumissionnairesUniques > 0 ? Math.round(enAttente / selectedSoumProjet.nbSoumissionnairesUniques * 100) : 0;
              // Séances uniques
              const seancesUniques = [...new Set(selectedSoumProjet.soumissionnaires.map(s => s.seance))].filter(Boolean);
              return (
                <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                  <Card className="border-0 shadow-md" style={{ borderTop: '4px solid #6366f1' }}>
                    <CardContent className="p-4 text-center">
                      <Users className="w-5 h-5 text-indigo-500 mx-auto mb-1" />
                      <p className="text-2xl font-bold text-indigo-700">{selectedSoumProjet.nbSoumissionnairesUniques}</p>
                      <p className="text-[10px] text-slate-500 uppercase tracking-wider">Soumissionnaires</p>
                    </CardContent>
                  </Card>
                  <Card className="border-0 shadow-md" style={{ borderTop: '4px solid #16a34a' }}>
                    <CardContent className="p-4 text-center">
                      <UserCheck className="w-5 h-5 text-green-500 mx-auto mb-1" />
                      <p className="text-2xl font-bold text-green-700">{admis}</p>
                      <p className="text-[10px] text-slate-500 uppercase tracking-wider">Admis ({tauxAdm}%)</p>
                    </CardContent>
                  </Card>
                  <Card className="border-0 shadow-md" style={{ borderTop: '4px solid #dc2626' }}>
                    <CardContent className="p-4 text-center">
                      <UserX className="w-5 h-5 text-red-500 mx-auto mb-1" />
                      <p className="text-2xl font-bold text-red-700">{ecarts}</p>
                      <p className="text-[10px] text-slate-500 uppercase tracking-wider">Ecartés ({tauxEcart}%)</p>
                    </CardContent>
                  </Card>
                  <Card className="border-0 shadow-md" style={{ borderTop: '4px solid #d97706' }}>
                    <CardContent className="p-4 text-center">
                      <Clock className="w-5 h-5 text-amber-500 mx-auto mb-1" />
                      <p className="text-2xl font-bold text-amber-700">{enAttente > 0 ? enAttente : '—'}</p>
                      <p className="text-[10px] text-slate-500 uppercase tracking-wider">En attente{enAttente > 0 ? ` (${tauxEnAttente}%)` : ''}</p>
                    </CardContent>
                  </Card>
                  <Card className="border-0 shadow-md" style={{ borderTop: '4px solid #7c3aed' }}>
                    <CardContent className="p-4 text-center">
                      <ClipboardList className="w-5 h-5 text-violet-500 mx-auto mb-1" />
                      <p className="text-2xl font-bold text-violet-700">{seancesUniques.length}</p>
                      <p className="text-[10px] text-slate-500 uppercase tracking-wider">Séances</p>
                    </CardContent>
                  </Card>
                </div>
              );
            })()}

            {/* Unique soumissionnaires summary */}
            {(() => {
              const uniqueNoms = [...new Set(selectedSoumProjet.soumissionnaires.filter(s => s.nom).map(s => s.nom!))];
              return uniqueNoms.length > 0 ? (
                <Card className="border-0 shadow-md" style={{ borderTop: '4px solid #6366f1' }}>
                  <CardHeader className="pb-2 pt-4 px-5">
                    <CardTitle className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                      <Users className="w-4 h-4 text-indigo-500" />
                      Soumissionnaires identifiés
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="px-5 pb-4">
                    <div className="flex flex-wrap gap-2">
                      {uniqueNoms.map(nom => {
                        const entries = selectedSoumProjet.soumissionnaires.filter(s => s.nom === nom);
                        const isAdmis = entries.some(e => isAdmisDecision(e.decisionCommission));
                        const isEcarte = entries.some(e => isEcarteDecision(e.decisionCommission));
                        const nbSeances = entries.length;
                        return (
                          <div key={nom} className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border transition-all duration-200
                            ${isAdmis ? 'bg-green-50 border-green-200 text-green-700' : isEcarte ? 'bg-red-50 border-red-200 text-red-700' : 'bg-amber-50 border-amber-200 text-amber-700'}`}>
                            {isAdmis ? <UserCheck className="w-4 h-4" /> : isEcarte ? <UserX className="w-4 h-4" /> : <Clock className="w-4 h-4" />}
                            <span>{nom}</span>
                            <span className="text-[10px] opacity-70">({nbSeances} séance{nbSeances > 1 ? 's' : ''})</span>
                          </div>
                        );
                      })}
                    </div>
                  </CardContent>
                </Card>
              ) : null;
            })()}

            {/* Detailed sessions table - grouped by Séance */}
            <Card className="border-0 shadow-md" style={{ borderTop: '4px solid #6366f1' }}>
              <CardHeader className="pb-2 pt-4 px-5">
                <CardTitle className="text-sm font-semibold text-slate-700 flex items-center gap-2">
                  <ClipboardList className="w-4 h-4 text-indigo-500" />
                  Déroulement des séances
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-gradient-to-r from-indigo-50 to-violet-50 border-b border-indigo-100 text-xs text-indigo-700 uppercase tracking-wider">
                        <th className="px-5 py-3.5 text-left">Séance</th>
                        <th className="px-5 py-3.5 text-left">Objet de la séance</th>
                        <th className="px-5 py-3.5 text-left">Président</th>
                        <th className="px-5 py-3.5 text-left">Soumissionnaire</th>
                        <th className="px-5 py-3.5 text-left">Décision Commission</th>
                        <th className="px-5 py-3.5 text-right">Offre financière</th>
                        <th className="px-5 py-3.5 text-left">Décision Offre Financière</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedSoumProjet.soumissionnaires.map((s, idx) => (
                        <tr key={idx} className={`border-b border-slate-100 hover:bg-indigo-50/30 transition-colors ${!s.nom ? 'opacity-50' : ''}`}>
                          <td className="px-5 py-3">
                            <div className="flex items-center gap-2">
                              <CalendarDays className="w-4 h-4 text-indigo-400" />
                              <span className="font-semibold text-slate-700 whitespace-nowrap">{formatSeanceLabel(s.seance)}</span>
                            </div>
                          </td>
                          <td className="px-5 py-3">
                            <Badge variant="outline" className="text-xs h-6 bg-white border-indigo-200 text-indigo-700 font-medium">{s.objetSeance}</Badge>
                          </td>
                          <td className="px-5 py-3 text-slate-700 font-medium">{s.president}</td>
                          <td className="px-5 py-3 font-bold text-slate-900">{s.nom || '—'}</td>
                          <td className="px-5 py-3">
                            {isAdmisDecision(s.decisionCommission) ? (
                              <Badge className="bg-green-100 text-green-700 border-0 text-xs gap-1"><UserCheck className="w-3 h-3" /> {s.decisionCommission}</Badge>
                            ) : isEcarteDecision(s.decisionCommission) ? (
                              <Badge className="bg-red-100 text-red-700 border-0 text-xs gap-1"><UserX className="w-3 h-3" /> {s.decisionCommission}</Badge>
                            ) : isReporteeDecision(s.decisionCommission) ? (
                              <Badge className="bg-amber-100 text-amber-700 border-0 text-xs gap-1"><Clock className="w-3 h-3" /> Reportée</Badge>
                            ) : isAnnuleDecision(s.decisionCommission) ? (
                              <Badge className="bg-slate-200 text-slate-700 border-0 text-xs gap-1"><XCircle className="w-3 h-3" /> {s.decisionCommission}</Badge>
                            ) : (
                              <span className="text-slate-500 text-xs">{s.decisionCommission || '—'}</span>
                            )}
                          </td>
                          <td className="px-5 py-3 text-right font-mono font-semibold text-slate-800">{s.offreFinanciere || '—'}</td>
                          <td className="px-5 py-3 text-slate-700">{s.decisionCommissionOF || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>

            {/* Source info */}
            <div className="text-center text-xs text-slate-400 py-3">
              Source : {soumissionnaireData?.fileName || 'soumissionnaires.xlsx'} — Mis à jour : {soumissionnaireData?.lastUpdated ? new Date(soumissionnaireData.lastUpdated).toLocaleString('fr-FR') : '—'}
            </div>
          </div>
        </div>
      )}

      </div>
    </div>
  );
}

/* ── Premium KPI Card Component ── */
function KPICard({
  title, value, subtitle, icon, trend, color, sparkData, format, unit
}: {
  title: string;
  value: number;
  subtitle: string;
  icon: React.ReactNode;
  trend: { value: number; label: string; up: boolean };
  color: 'blue' | 'green' | 'amber' | 'violet' | 'red';
  sparkData: number[];
  format?: 'number' | 'mdh' | 'amount';
  unit?: string;
}) {
  const colorMap = {
    blue: { gradient: 'from-blue-500 to-blue-600', shadow: 'shadow-blue-500/20', glow: 'glow-blue', border: '#3b82f6', spark: '#3b82f6', bg: 'from-blue-50/80 to-white' },
    green: { gradient: 'from-green-500 to-green-600', shadow: 'shadow-green-500/20', glow: 'glow-green', border: '#16a34a', spark: '#16a34a', bg: 'from-green-50/80 to-white' },
    amber: { gradient: 'from-amber-500 to-amber-600', shadow: 'shadow-amber-500/20', glow: 'glow-amber', border: '#d97706', spark: '#d97706', bg: 'from-amber-50/80 to-white' },
    violet: { gradient: 'from-violet-500 to-violet-600', shadow: 'shadow-violet-500/20', glow: 'glow-violet', border: '#7c3aed', spark: '#7c3aed', bg: 'from-violet-50/80 to-white' },
    red: { gradient: 'from-red-500 to-red-600', shadow: 'shadow-red-500/20', glow: 'glow-red', border: '#dc2626', spark: '#dc2626', bg: 'from-red-50/80 to-white' },
  };

  const c = colorMap[color];

  return (
    <Card className={`border-0 shadow-md bg-gradient-to-br ${c.bg} hover:shadow-lg transition-all duration-300 overflow-hidden ${c.glow}`}
      style={{ borderTop: `4px solid ${c.border}` }}>
      <CardContent className="p-4 sm:p-5 space-y-3">
        <div className="flex items-start justify-between">
          <div className="relative">
            <div className="absolute inset-0 rounded-xl bg-gradient-to-br from-white/20 to-transparent animate-ring-pulse" />
            <div className={`relative w-10 h-10 rounded-xl bg-gradient-to-br ${c.gradient} flex items-center justify-center shadow-lg ${c.shadow} text-white`}>
              {icon}
            </div>
          </div>
          <div className="flex flex-col items-end gap-1">
            <div className="flex items-center gap-1 text-[10px]">
              {trend.up ? (
                <ArrowUpRight className="w-3 h-3 text-green-500" />
              ) : (
                <ArrowDownRight className="w-3 h-3 text-red-500" />
              )}
              <span className={`font-bold ${trend.up ? 'text-green-600' : 'text-red-600'}`}>{trend.value}%</span>
              <span className="text-slate-400">{trend.label}</span>
            </div>
            {sparkData.length >= 2 && <Sparkline data={sparkData} color={c.spark} />}
          </div>
        </div>
        <div>
          <p className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
            <AnimatedNumber value={value} format={format} />
            {unit || ''}
          </p>
          <p className="text-[10px] text-slate-400 mt-0.5">{title}</p>
        </div>
        <p className="text-[10px] text-slate-400 leading-relaxed">{subtitle}</p>
      </CardContent>
    </Card>
  );
}
