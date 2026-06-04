import { useState, useRef } from "react";

/* ─── Nigerian Code Constants ──────────────────────────────────── */
const NIG = {
  concrete: {
    "C20": { fcu: 20 }, "C25": { fcu: 25 }, "C30": { fcu: 30 },
    "C35": { fcu: 35 }, "C40": { fcu: 40 },
  },
  soil: {
    "Laterite (Good)": 150, "Sandy Loam": 100, "Firm Clay": 80,
    "Soft Clay": 50, "Rock": 500, "Swamp/Waterlogged": 20,
  },
  liveLoad: { residential: 1.5, office: 2.5, retail: 4.0, parking: 5.0, roof: 0.75 },
  wind: { "Zone 1 (Inland)": 0.5, "Zone 2 (Coastal Fringe)": 0.8, "Zone 3 (Coastal/Lagos)": 1.2 },
  seismic: { "Zone I (Low)": 0.1, "Zone II (Moderate)": 0.2, "Zone III (High)": 0.3 },
  fy: 460,
  cover: { mild: 20, moderate: 25, severe: 40 },
};

/* ─── Structural Error Detection ───────────────────────────────── */
function detectErrors(rooms, params) {
  const errors = [];
  const warnings = [];

  rooms.forEach(r => {
    const minDim = Math.min(r.w, r.h);
    const maxDim = Math.max(r.w, r.h);
    if (maxDim > 9)
      errors.push({ room: r.name, code: "E01", severity: "error",
        issue: `Span of ${maxDim.toFixed(1)}m exceeds practical slab span limit (9m)`,
        remedy: "Introduce intermediate beam or column at midspan. Consider post-tensioned slab if span must remain. Ref: BS 8110 Cl.3.5.7" });
    if (maxDim / minDim > 2.5)
      warnings.push({ room: r.name, code: "W01", severity: "warning",
        issue: `Aspect ratio ${(maxDim / minDim).toFixed(1)} > 2.5 — slab behaves as one-way`,
        remedy: "One-way slab design required. Provide secondary reinforcement at 20% of main steel. Ref: BS 8110 Cl.3.5.3" });
    if (minDim < 1.5 && r.type !== "corridor")
      warnings.push({ room: r.name, code: "W02", severity: "warning",
        issue: `Room width ${minDim.toFixed(1)}m is unusually narrow for a ${r.type}`,
        remedy: "Review architectural layout. Ensure clear width meets NIS accessibility requirements (min 1.8m habitable)." });
    if (r.w * r.h > 50)
      warnings.push({ room: r.name, code: "W03", severity: "warning",
        issue: `Large open area ${(r.w * r.h).toFixed(0)}m² — column-free space requires transfer structure`,
        remedy: "Provide transfer beam/plate or introduce intermediate columns. Engage a structural engineer." });
  });

  if (params.floors > 4 && params.soilType.includes("Clay"))
    errors.push({ room: "Foundation", code: "E02", severity: "error",
      issue: `${params.floors}-storey building on clay soil without geotechnical investigation`,
      remedy: "Commission a full site investigation per BS 5930. Consider bored piles or raft on pile caps. Ref: BS 8004 Cl.6" });
  if (params.soilType === "Swamp/Waterlogged")
    errors.push({ room: "Foundation", code: "E03", severity: "error",
      issue: "Swamp/waterlogged soil — direct foundation inadmissible",
      remedy: "Driven concrete piles (min 300mm dia) or bored piles required. Pile cap and ground beam system mandatory. Min C35 concrete below ground. Ref: BS 8004 Cl.7" });
  if (params.floors > 10 && !["Rock", "Laterite (Good)"].includes(params.soilType))
    errors.push({ room: "Foundation", code: "E04", severity: "error",
      issue: `${params.floors} storeys on ${params.soilType} — deep foundation required`,
      remedy: "Piled raft foundation. Min 600mm diameter bored piles. Pile load test mandatory before construction. Ref: BS 8004 / NIS EN 1997" });
  if (params.columnGrid > 7.5)
    warnings.push({ room: "Column Layout", code: "W04", severity: "warning",
      issue: `Column spacing ${params.columnGrid}m exceeds recommended 7.5m for RC frames`,
      remedy: "Reduce column spacing or use post-tensioned flat slab. Long spans increase beam depth and cost." });
  if (params.floors > 6 && params.windZone === "Zone 3 (Coastal/Lagos)")
    errors.push({ room: "Lateral System", code: "E05", severity: "error",
      issue: "Tall building in coastal wind zone requires formal wind engineering study",
      remedy: "Provide shear walls or braced core at min 10% of plan area in each direction. Wind tunnel study recommended for buildings >20m. Ref: NIS EN 1991-1-4" });
  if (!rooms.some(r => r.type === "staircase") && params.floors > 1)
    errors.push({ room: "Egress", code: "E06", severity: "error",
      issue: `No staircase defined for ${params.floors}-storey building`,
      remedy: "Provide minimum one staircase. For buildings >2 storeys, two escape staircases required (NIS Building Code Cl.9). Min width 1.2m." });

  return [...errors, ...warnings];
}

/* ─── Core Structural Analysis Engine ─────────────────────────── */
function runAnalysis(rooms, params) {
  const { floors, buildingUse, soilType, concreteGrade, columnGrid, windZone, seismicZone, exposure } = params;
  const fcu = NIG.concrete[concreteGrade]?.fcu || 25;
  const soilCap = NIG.soil[soilType] || 100;
  const liveLoad = NIG.liveLoad[buildingUse] || 1.5;
  const windCoeff = NIG.wind[windZone] || 0.5;
  const seismicCoeff = NIG.seismic[seismicZone] || 0.1;
  const coverMM = NIG.cover[exposure] || 25;

  const floorArea = rooms.reduce((s, r) => s + r.w * r.h, 0) || 96;
  const totalArea = floorArea * floors;
  const maxSpan = rooms.length > 0 ? Math.max(...rooms.map(r => Math.max(r.w, r.h))) : 5;

  // Slab
  const slabThkMM = Math.max(125, Math.ceil(maxSpan * 1000 / 36 / 25) * 25);
  const deadLoad = 24 * slabThkMM / 1000 + 1.5 + 1.0;
  const uls = 1.4 * deadLoad + 1.6 * liveLoad;

  // Columns
  const numCols = Math.max(4, Math.ceil(floorArea / (columnGrid * columnGrid)) + 4);
  const loadPerCol = uls * floorArea * floors / numCols;
  const reqColArea = loadPerCol * 1000 / (0.35 * fcu + 0.67 * NIG.fy * 0.015);
  const colSz = Math.max(225, Math.ceil(Math.sqrt(reqColArea) / 25) * 25);
  const slenderness = (floors * 3000) / colSz;
  const colRebar = colSz >= 350 ? "8Y25" : colSz >= 275 ? "6Y20" : "4Y16";
  const colLinks = colSz >= 300 ? "Y10@200" : "Y8@200";

  // Beams
  const beamDepth = Math.max(400, Math.ceil(maxSpan * 1000 / 14 / 25) * 25);
  const beamWidth = Math.max(225, Math.ceil(beamDepth * 0.4 / 25) * 25);
  const beamMainBot = beamDepth >= 600 ? "4Y25" : beamDepth >= 500 ? "3Y25" : "3Y20";
  const beamMainTop = beamDepth >= 600 ? "2Y25" : "2Y20";

  // Foundation
  const needsPiles = soilCap < 50;
  const footingArea = loadPerCol / soilCap;
  const footingSize = Math.ceil(Math.sqrt(footingArea) * 100) / 100;
  const footingDepth = Math.max(0.5, footingSize * 0.35);
  const footingRebar = footingSize > 2 ? "Y16@150 B.W." : "Y12@150 B.W.";

  // Wind & Seismic
  const bldgHeight = floors * 3.2;
  const bldgWidth = Math.sqrt(floorArea);
  const qp = 0.5 * 1.25 * (windCoeff * 42) ** 2 / 1000;
  const windForce = 0.8 * qp * bldgHeight * bldgWidth;
  const totalWt = (deadLoad + 0.3 * liveLoad) * totalArea;
  const seismicBase = seismicCoeff * totalWt;

  return {
    "Total Floor Area (m²)": totalArea.toFixed(1),
    "No. of Floors": floors,
    "Building Use": buildingUse,
    "Gross Floor Area / Floor (m²)": floorArea.toFixed(1),
    "No. of Rooms": rooms.length,
    "Dead Load Gk (kN/m²)": deadLoad.toFixed(2),
    "Live Load Qk (kN/m²)": liveLoad.toFixed(2),
    "ULS Design Load (kN/m²)": uls.toFixed(2),
    "Load Combination": "1.4Gk + 1.6Qk (BS 8110 Cl.2.4.3)",
    "Slab Thickness (mm)": slabThkMM,
    "Slab Main Rebar": `Y${slabThkMM >= 200 ? 16 : 12}@200 B.W.`,
    "Slab Distribution Rebar": `Y${slabThkMM >= 200 ? 12 : 10}@250 B.W.`,
    "Slab Concrete Cover (mm)": coverMM,
    "Slab Span/Depth Ratio": (maxSpan * 1000 / slabThkMM).toFixed(1),
    "Slab Ref. Clause": "BS 8110 Cl.3.5",
    "Max Structural Span (m)": maxSpan.toFixed(2),
    "Beam Width (mm)": beamWidth,
    "Beam Overall Depth (mm)": beamDepth,
    "Beam Bot. Main Steel": beamMainBot,
    "Beam Top Steel (Support)": beamMainTop,
    "Beam Shear Links (Span)": "Y10@150",
    "Beam Shear Links (Support)": "Y10@100",
    "Beam Effective Depth (mm)": beamDepth - coverMM - 8,
    "Beam Span/Depth Ratio": (maxSpan * 1000 / beamDepth).toFixed(1),
    "Beam Ref. Clause": "BS 8110 Cl.3.4",
    "No. of Columns (Est.)": numCols,
    "Column Grid Spacing (m)": columnGrid,
    "Column Size (mm × mm)": `${colSz} × ${colSz}`,
    "Column Main Steel": `${colRebar} (1.5% ρ)`,
    "Column Links": colLinks,
    "Axial Load per Column (kN)": (loadPerCol / 1000).toFixed(0),
    "Slenderness Ratio (le/h)": slenderness.toFixed(1),
    "Slenderness Limit": "15 (BS 8110 Cl.3.8.1)",
    "Slenderness Status": slenderness <= 15 ? "PASS" : "FAIL — provide lateral bracing",
    "Column Ref. Clause": "BS 8110 Cl.3.8",
    "Soil Type": soilType,
    "Allowable Bearing Capacity (kN/m²)": soilCap,
    "Foundation Type": needsPiles ? "Piled Foundation" : footingSize > 2.5 ? "Raft Foundation" : "Pad Footing",
    "Pad Footing Size (m × m)": needsPiles ? "N/A — piling required" : `${footingSize.toFixed(2)} × ${footingSize.toFixed(2)}`,
    "Foundation Depth (m)": needsPiles ? "Min. 10m pile length" : footingDepth.toFixed(2),
    "Foundation Rebar": needsPiles ? "300mm dia. bored piles" : footingRebar,
    "Foundation Concrete": "C30 minimum (below ground)",
    "Foundation Ref. Clause": "BS 8004 / NIS EN 1997",
    "Wind Zone": windZone,
    "Design Wind Speed (m/s)": (windCoeff * 42).toFixed(1),
    "Peak Wind Pressure qp (kN/m²)": qp.toFixed(3),
    "Total Wind Base Shear (kN)": windForce.toFixed(1),
    "Wind Code": "NIS EN 1991-1-4",
    "Seismic Zone": seismicZone,
    "Seismic Coefficient ag": seismicCoeff.toFixed(2),
    "Seismic Base Shear (kN)": seismicBase.toFixed(1),
    "Seismic Code": "NIS EN 1998-1",
    "Concrete Grade": `${concreteGrade} (fcu = ${fcu} N/mm²)`,
    "Steel Grade": "Grade 460 (fy = 460 N/mm²)",
    "Exposure Class": exposure,
    "Nominal Cover (mm)": coverMM,
    "Structural Design Code": "BS 8110:1997 / NIS 444:2015",
    "Foundation Code": "BS 8004 / NIS EN 1997",
    "Wind Code (Full)": "NIS EN 1991-1-4:2015",
    "Seismic Code (Full)": "NIS EN 1998-1:2015",
    "Fire Resistance": "1.5 hours minimum (NIS)",
    "Engineer Sign-off Required": "COREN Registered Structural Engineer",
  };
}

/* ─── CSV Export ───────────────────────────────────────────────── */
function exportCSV(results, errors, params, rooms) {
  const rows = [
    ["STRUCTURA-NG — NIGERIAN STRUCTURAL ANALYSIS REPORT"],
    ["Generated", new Date().toLocaleDateString("en-NG", { dateStyle: "long" })],
    ["Project", `${params.floors}-Storey ${params.buildingUse} Building`],
    [],
    ["SECTION", "PARAMETER", "VALUE", "NOTES"],
  ];
  const sections = {
    "PROJECT SUMMARY": ["Total Floor Area (m²)","No. of Floors","Building Use","Gross Floor Area / Floor (m²)","No. of Rooms"],
    "LOADING": ["Dead Load Gk (kN/m²)","Live Load Qk (kN/m²)","ULS Design Load (kN/m²)","Load Combination"],
    "SLAB DESIGN": ["Slab Thickness (mm)","Slab Main Rebar","Slab Distribution Rebar","Slab Concrete Cover (mm)","Slab Span/Depth Ratio","Slab Ref. Clause"],
    "BEAM DESIGN": ["Max Structural Span (m)","Beam Width (mm)","Beam Overall Depth (mm)","Beam Bot. Main Steel","Beam Top Steel (Support)","Beam Shear Links (Span)","Beam Shear Links (Support)","Beam Span/Depth Ratio","Beam Ref. Clause"],
    "COLUMN DESIGN": ["No. of Columns (Est.)","Column Grid Spacing (m)","Column Size (mm × mm)","Column Main Steel","Column Links","Axial Load per Column (kN)","Slenderness Ratio (le/h)","Slenderness Limit","Slenderness Status","Column Ref. Clause"],
    "FOUNDATION DESIGN": ["Soil Type","Allowable Bearing Capacity (kN/m²)","Foundation Type","Pad Footing Size (m × m)","Foundation Depth (m)","Foundation Rebar","Foundation Concrete","Foundation Ref. Clause"],
    "LATERAL LOADS": ["Wind Zone","Design Wind Speed (m/s)","Peak Wind Pressure qp (kN/m²)","Total Wind Base Shear (kN)","Wind Code","Seismic Zone","Seismic Coefficient ag","Seismic Base Shear (kN)","Seismic Code"],
    "MATERIALS & COMPLIANCE": ["Concrete Grade","Steel Grade","Nominal Cover (mm)","Structural Design Code","Foundation Code","Engineer Sign-off Required"],
  };
  Object.entries(sections).forEach(([section, keys]) => {
    rows.push([], [section]);
    keys.forEach(k => results[k] !== undefined && rows.push(["", k, results[k], ""]));
  });
  if (errors.length > 0) {
    rows.push([], ["STRUCTURAL ISSUES"]);
    rows.push(["", "Code", "Severity", "Issue", "Remedy"]);
    errors.forEach(e => rows.push(["", e.code, e.severity.toUpperCase(), e.issue, e.remedy]));
  }
  if (rooms.length > 0) {
    rows.push([], ["ROOM SCHEDULE"]);
    rows.push(["", "Room", "Type", "Width (m)", "Depth (m)", "Area (m²)"]);
    rooms.forEach(r => rows.push(["", r.name, r.type, r.w, r.h, (r.w * r.h).toFixed(1)]));
  }
  rows.push([], ["DISCLAIMER","Results are for feasibility only. Must be verified by a COREN-registered Structural Engineer before construction."]);
  const csv = rows.map(r => r.map(c => `"${String(c).replace(/"/g,'""')}"`).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a"); a.href = url;
  a.download = `STRUCTURA_NG_${new Date().toISOString().slice(0,10)}.csv`;
  a.click(); URL.revokeObjectURL(url);
}

/* ─── Main App ─────────────────────────────────────────────────── */
export default function App() {
  const [step, setStep] = useState("upload");
  const [uploadedFile, setUploadedFile] = useState(null);
  const [filePreview, setFilePreview] = useState(null);
  const [fileBase64, setFileBase64] = useState(null);
  const [fileType, setFileType] = useState(null);
  const [aiParsing, setAiParsing] = useState(false);
  const [aiRooms, setAiRooms] = useState([]);
  const [aiSummary, setAiSummary] = useState("");
  const [params, setParams] = useState({
    floors: 2, buildingUse: "residential", soilType: "Laterite (Good)",
    concreteGrade: "C25", columnGrid: 5, windZone: "Zone 1 (Inland)",
    seismicZone: "Zone I (Low)", exposure: "moderate",
  });
  const [results, setResults] = useState(null);
  const [editedResults, setEditedResults] = useState({});
  const [errors, setErrors] = useState([]);
  const [analyzing, setAnalyzing] = useState(false);
  const [activeTab, setActiveTab] = useState("summary");
  const [toast, setToast] = useState(null);
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef();

  const showToast = (msg, type = "ok") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3500);
  };

  const handleFile = async (file) => {
    if (!file) return;
    const isPDF = file.type === "application/pdf";
    const isImage = file.type.startsWith("image/");
    if (!isPDF && !isImage) { showToast("Please upload a PDF or image file", "error"); return; }
    setUploadedFile(file);
    setFileType(isPDF ? "pdf" : "image");
    const reader = new FileReader();
    reader.onload = e => {
      const dataUrl = e.target.result;
      setFileBase64(dataUrl.split(",")[1]);
      if (isImage) setFilePreview(dataUrl);
      else setFilePreview(null);
    };
    reader.readAsDataURL(file);
  };

  const parseFloorPlan = async () => {
    if (!fileBase64) return;
    setAiParsing(true);
    try {
      const contentArr = [
        {
          type: fileType === "pdf" ? "document" : "image",
          source: { type: "base64", media_type: fileType === "pdf" ? "application/pdf" : uploadedFile.type, data: fileBase64 }
        },
        {
          type: "text",
          text: `You are a structural engineering assistant. Analyse this floor plan and extract all rooms/spaces. For each room return name, type (bedroom/living/kitchen/bathroom/office/corridor/staircase/store/other), w (width in metres, round to 0.5), h (depth in metres, round to 0.5). Return ONLY valid JSON, no markdown:\n{"summary":"brief description","planWidth":<number>,"planDepth":<number>,"rooms":[{"name":"...","type":"...","w":<number>,"h":<number>}]}`
        }
      ];
      // Use /api/claude proxy in production, direct URL in dev if needed
      const apiUrl = "/api/claude";
      const resp = await fetch(apiUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: "claude-sonnet-4-20250514", max_tokens: 1000, messages: [{ role: "user", content: contentArr }] }),
      });
      const data = await resp.json();
      const text = data.content?.find(b => b.type === "text")?.text || "";
      const parsed = JSON.parse(text.replace(/```json|```/g, "").trim());
      setAiRooms(parsed.rooms || []);
      setAiSummary(parsed.summary || "");
      showToast(`Detected ${parsed.rooms?.length || 0} rooms`, "ok");
      setStep("params");
    } catch (err) {
      showToast("Could not parse floor plan — check your API key and try again", "error");
      console.error(err);
    }
    setAiParsing(false);
  };

  const runFull = async () => {
    setAnalyzing(true);
    await new Promise(r => setTimeout(r, 800));
    const res = runAnalysis(aiRooms, params);
    const errs = detectErrors(aiRooms, params);
    setResults(res);
    setEditedResults({ ...res });
    setErrors(errs);
    setStep("results");
    setActiveTab("summary");
    setAnalyzing(false);
  };

  const SECTIONS = {
    summary: ["Total Floor Area (m²)","No. of Floors","Building Use","Gross Floor Area / Floor (m²)","No. of Rooms","Dead Load Gk (kN/m²)","Live Load Qk (kN/m²)","ULS Design Load (kN/m²)","Load Combination"],
    slab: ["Slab Thickness (mm)","Slab Main Rebar","Slab Distribution Rebar","Slab Concrete Cover (mm)","Slab Span/Depth Ratio","Slab Ref. Clause"],
    beams: ["Max Structural Span (m)","Beam Width (mm)","Beam Overall Depth (mm)","Beam Bot. Main Steel","Beam Top Steel (Support)","Beam Shear Links (Span)","Beam Shear Links (Support)","Beam Effective Depth (mm)","Beam Span/Depth Ratio","Beam Ref. Clause"],
    columns: ["No. of Columns (Est.)","Column Grid Spacing (m)","Column Size (mm × mm)","Column Main Steel","Column Links","Axial Load per Column (kN)","Slenderness Ratio (le/h)","Slenderness Limit","Slenderness Status","Column Ref. Clause"],
    foundation: ["Soil Type","Allowable Bearing Capacity (kN/m²)","Foundation Type","Pad Footing Size (m × m)","Foundation Depth (m)","Foundation Rebar","Foundation Concrete","Foundation Ref. Clause"],
    lateral: ["Wind Zone","Design Wind Speed (m/s)","Peak Wind Pressure qp (kN/m²)","Total Wind Base Shear (kN)","Wind Code","Seismic Zone","Seismic Coefficient ag","Seismic Base Shear (kN)","Seismic Code"],
    materials: ["Concrete Grade","Steel Grade","Nominal Cover (mm)","Structural Design Code","Foundation Code","Wind Code (Full)","Seismic Code (Full)","Fire Resistance","Engineer Sign-off Required"],
  };
  const TAB_LABELS = { summary:"📋 Summary & Loads", slab:"🟫 Slab", beams:"— Beams", columns:"⬛ Columns", foundation:"🏗 Foundation", lateral:"💨 Lateral", materials:"🧱 Materials" };

  const S = { // inline styles shorthand object
    wrap: { fontFamily:"'DM Mono','Courier New',monospace", background:"#0f0f0f", minHeight:"100vh", color:"#d4c9a8", display:"flex", flexDirection:"column" },
    hdr: { background:"#0a0a0a", borderBottom:"1px solid #1a1a1a", padding:"12px 24px", display:"flex", alignItems:"center", gap:12 },
    logo: { fontFamily:"Georgia,serif", fontSize:18, fontWeight:700, color:"#c8a96e", letterSpacing:"0.02em" },
    codePill: { fontSize:9, padding:"2px 7px", background:"#1a1a0a", border:"1px solid #3a3020", borderRadius:2, color:"#8a7050", letterSpacing:"0.05em" },
    stepbar: { background:"#0a0a0a", borderBottom:"1px solid #1a1a1a", padding:"8px 24px", display:"flex", gap:20, alignItems:"center" },
    stepN: (active) => ({ width:20, height:20, borderRadius:"50%", display:"flex", alignItems:"center", justifyContent:"center", fontSize:10, fontWeight:500, background: active?"#c8a96e":"#1a1a1a", color: active?"#0f0f0f":"#4a4030", border:`1px solid ${active?"#c8a96e":"#2a2a2a"}` }),
    btn: { background:"#c8a96e", color:"#0f0f0f", border:"none", padding:"9px 20px", borderRadius:4, fontFamily:"'DM Mono','Courier New',monospace", fontSize:12, fontWeight:500, cursor:"pointer", letterSpacing:"0.05em" },
    btnGhost: { background:"transparent", border:"1px solid #2a2a2a", color:"#8a8070", padding:"7px 14px", borderRadius:4, fontFamily:"'DM Mono','Courier New',monospace", fontSize:11, cursor:"pointer" },
    btnGreen: { background:"#1a3a1a", border:"1px solid #2d6a2d", color:"#5cb85c", padding:"9px 18px", borderRadius:4, fontFamily:"'DM Mono','Courier New',monospace", fontSize:12, cursor:"pointer" },
    inp: { background:"#1a1a1a", border:"1px solid #2a2a2a", color:"#d4c9a8", padding:"6px 9px", borderRadius:4, fontFamily:"'DM Mono','Courier New',monospace", fontSize:11, width:"100%" },
    sel: { background:"#1a1a1a", border:"1px solid #2a2a2a", color:"#d4c9a8", padding:"6px 9px", borderRadius:4, fontFamily:"'DM Mono','Courier New',monospace", fontSize:11, width:"100%", cursor:"pointer" },
    card: { background:"#141414", border:"1px solid #1f1f1f", borderRadius:6, padding:"14px 16px", marginBottom:14 },
    rrow: { display:"flex", borderBottom:"1px solid #111", alignItems:"stretch" },
    rk: { flex:"0 0 54%", padding:"6px 10px", fontSize:11, color:"#6a6050", borderRight:"1px solid #111", display:"flex", alignItems:"center" },
    rv: { flex:1, padding:"4px 6px", fontSize:11, color:"#d4c9a8", display:"flex", alignItems:"center", gap:6 },
    editable: { border:"none", background:"transparent", color:"#d4c9a8", fontFamily:"'DM Mono','Courier New',monospace", fontSize:11, width:"100%", padding:"2px 4px" },
    badgeOk: { fontSize:9, padding:"1px 6px", borderRadius:2, background:"#1a3a1a", color:"#5cb85c", border:"1px solid #2d5a2d", fontWeight:500 },
    badgeFail: { fontSize:9, padding:"1px 6px", borderRadius:2, background:"#3a0a0a", color:"#d9534f", border:"1px solid #5a1a1a", fontWeight:500 },
    badgeWarn: { fontSize:9, padding:"1px 6px", borderRadius:2, background:"#3a2a0a", color:"#c8a96e", border:"1px solid #5a4a1a", fontWeight:500 },
  };

  return (
    <div style={S.wrap}>
      {/* Header */}
      <div style={S.hdr}>
        <div style={S.logo}>STRUCTURA·NG</div>
        <div style={{ fontSize:9, color:"#4a4030", letterSpacing:"0.15em", textTransform:"uppercase" }}>Nigerian Structural Analysis</div>
        <div style={{ marginLeft:"auto", display:"flex", gap:5 }}>
          {["BS 8110","NIS 444","EN 1998","BS 8004"].map(c => <span key={c} style={S.codePill}>{c}</span>)}
        </div>
      </div>

      {/* Step bar */}
      <div style={S.stepbar}>
        {[["upload","1","Upload floor plan"],["params","2","Configure"],["results","3","Results"]].map(([s,n,label]) => (
          <div key={s} style={{ display:"flex", alignItems:"center", gap:7, cursor:"pointer" }} onClick={() => (results || s==="upload") && setStep(s)}>
            <div style={S.stepN(step===s)}>{n}</div>
            <span style={{ fontSize:11, color: step===s?"#c8a96e":"#4a4030" }}>{label}</span>
          </div>
        ))}
        {results && (
          <div style={{ marginLeft:"auto", display:"flex", gap:8 }}>
            <button style={S.btnGhost} onClick={() => { exportCSV(editedResults, errors, params, aiRooms); showToast("CSV downloaded — import at sheets.new", "ok"); }}>⬇ Download CSV</button>
          </div>
        )}
      </div>

      {/* STEP 1: UPLOAD */}
      {step === "upload" && (
        <div style={{ flex:1, display:"flex", alignItems:"center", justifyContent:"center", padding:40 }}>
          <div style={{ maxWidth:520, width:"100%" }}>
            <div style={{ fontFamily:"Georgia,serif", fontSize:26, color:"#c8a96e", marginBottom:6 }}>Upload Floor Plan</div>
            <div style={{ fontSize:12, color:"#6a6050", marginBottom:28 }}>Upload a PDF or photo. Claude AI will read and extract rooms automatically.</div>
            <div
              style={{ border:`2px dashed ${dragOver?"#c8a96e":"#2a2a2a"}`, background: dragOver?"#151510":"transparent", borderRadius:8, padding:"40px 28px", textAlign:"center", cursor:"pointer", transition:"all .2s" }}
              onClick={() => fileRef.current.click()}
              onDragOver={e => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={e => { e.preventDefault(); setDragOver(false); handleFile(e.dataTransfer.files[0]); }}>
              <input ref={fileRef} type="file" accept=".pdf,image/*" style={{ display:"none" }} onChange={e => handleFile(e.target.files[0])} />
              {!uploadedFile ? (
                <>
                  <div style={{ fontSize:36, marginBottom:10 }}>📐</div>
                  <div style={{ fontSize:13, color:"#8a8070", marginBottom:5 }}>Drop PDF or image here</div>
                  <div style={{ fontSize:11, color:"#4a4030" }}>PDF floor plans · JPG · PNG · WEBP</div>
                </>
              ) : (
                <>
                  {filePreview && <img src={filePreview} alt="Floor plan preview" style={{ maxHeight:200, maxWidth:"100%", marginBottom:10, borderRadius:4, objectFit:"contain" }} />}
                  {!filePreview && <div style={{ fontSize:36, marginBottom:8 }}>📄</div>}
                  <div style={{ fontSize:13, color:"#c8a96e" }}>{uploadedFile.name}</div>
                  <div style={{ fontSize:11, color:"#6a6050", marginTop:3 }}>{(uploadedFile.size/1024).toFixed(0)} KB · {fileType?.toUpperCase()}</div>
                </>
              )}
            </div>
            {uploadedFile && (
              <div style={{ marginTop:16, display:"flex", gap:10 }}>
                <button style={{ ...S.btn, flex:1 }} onClick={parseFloorPlan} disabled={aiParsing}>
                  {aiParsing ? "🔍 Reading with AI..." : "🔍 Analyse with AI →"}
                </button>
                <button style={S.btnGhost} onClick={() => { setStep("params"); }}>Skip</button>
              </div>
            )}
            {!uploadedFile && (
              <div style={{ marginTop:14, textAlign:"center" }}>
                <button style={S.btnGhost} onClick={() => setStep("params")}>Skip — enter manually</button>
              </div>
            )}
            {aiParsing && (
              <div style={{ marginTop:20, textAlign:"center", fontSize:11, color:"#6a6050" }}>
                Claude is reading your floor plan dimensions and spaces...
              </div>
            )}
            {aiSummary && (
              <div style={{ marginTop:14, background:"#151510", border:"1px solid #3a3020", borderRadius:4, padding:"10px 14px", fontSize:11, color:"#a09070" }}>
                <span style={{ color:"#c8a96e" }}>AI Reading: </span>{aiSummary}
              </div>
            )}
          </div>
        </div>
      )}

      {/* STEP 2: PARAMS */}
      {step === "params" && (
        <div style={{ flex:1, overflowY:"auto", padding:28 }}>
          <div style={{ maxWidth:860, margin:"0 auto" }}>
            <div style={{ fontFamily:"Georgia,serif", fontSize:22, color:"#c8a96e", marginBottom:20 }}>Configure Parameters</div>
            <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:24 }}>
              {/* Params */}
              <div>
                <div style={{ fontSize:9, letterSpacing:"0.12em", color:"#6a6050", textTransform:"uppercase", marginBottom:12, borderBottom:"1px solid #1a1a1a", paddingBottom:6 }}>Building Parameters</div>
                <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:10 }}>
                  {[
                    { label:"Building Use", key:"buildingUse", type:"select", opts:["residential","office","retail","parking"] },
                    { label:"No. of Floors", key:"floors", type:"number", min:1, max:30 },
                    { label:"Column Grid (m)", key:"columnGrid", type:"number", min:3, max:10 },
                    { label:"Soil Type", key:"soilType", type:"select", opts:Object.keys(NIG.soil) },
                    { label:"Concrete Grade", key:"concreteGrade", type:"select", opts:Object.keys(NIG.concrete) },
                    { label:"Wind Zone", key:"windZone", type:"select", opts:Object.keys(NIG.wind) },
                    { label:"Seismic Zone", key:"seismicZone", type:"select", opts:Object.keys(NIG.seismic) },
                    { label:"Exposure Class", key:"exposure", type:"select", opts:["mild","moderate","severe"] },
                  ].map(p => (
                    <div key={p.key}>
                      <div style={{ fontSize:9, color:"#6a6050", letterSpacing:"0.08em", textTransform:"uppercase", marginBottom:4 }}>{p.label}</div>
                      {p.type === "number"
                        ? <input type="number" style={S.inp} min={p.min} max={p.max} value={params[p.key]} onChange={e => setParams(pr => ({ ...pr, [p.key]:+e.target.value }))} />
                        : <select style={S.sel} value={params[p.key]} onChange={e => setParams(pr => ({ ...pr, [p.key]:e.target.value }))}>
                            {p.opts.map(o => <option key={o} value={o}>{o}</option>)}
                          </select>
                      }
                    </div>
                  ))}
                </div>
              </div>
              {/* Rooms */}
              <div>
                <div style={{ fontSize:9, letterSpacing:"0.12em", color:"#6a6050", textTransform:"uppercase", marginBottom:12, borderBottom:"1px solid #1a1a1a", paddingBottom:6 }}>
                  Room Schedule {aiRooms.length > 0 && `(${aiRooms.length} rooms · ${aiRooms.reduce((s,r)=>s+r.w*r.h,0).toFixed(0)} m²)`}
                </div>
                <div style={{ maxHeight:340, overflowY:"auto" }}>
                  <div style={{ display:"grid", gridTemplateColumns:"1fr 70px 70px 50px 24px", gap:4, fontSize:9, color:"#6a6050", marginBottom:6, letterSpacing:"0.08em" }}>
                    <span>NAME</span><span>W(m)</span><span>D(m)</span><span>AREA</span><span></span>
                  </div>
                  {aiRooms.map((r,i) => (
                    <div key={i} style={{ display:"grid", gridTemplateColumns:"1fr 70px 70px 50px 24px", gap:4, alignItems:"center", borderBottom:"1px solid #111", paddingBottom:4, marginBottom:4 }}>
                      <input style={{ ...S.inp, fontSize:10 }} value={r.name} onChange={e => setAiRooms(rs => rs.map((x,j) => j===i?{...x,name:e.target.value}:x))} />
                      <input type="number" style={{ ...S.inp, fontSize:10 }} value={r.w} step="0.5" min="1" onChange={e => setAiRooms(rs => rs.map((x,j) => j===i?{...x,w:+e.target.value}:x))} />
                      <input type="number" style={{ ...S.inp, fontSize:10 }} value={r.h} step="0.5" min="1" onChange={e => setAiRooms(rs => rs.map((x,j) => j===i?{...x,h:+e.target.value}:x))} />
                      <span style={{ fontSize:10, color:"#8a8070" }}>{(r.w*r.h).toFixed(0)}m²</span>
                      <button style={{ background:"none", border:"none", color:"#5a2020", cursor:"pointer", fontSize:14 }} onClick={() => setAiRooms(rs => rs.filter((_,j)=>j!==i))}>×</button>
                    </div>
                  ))}
                  <button style={{ ...S.btnGhost, marginTop:8, fontSize:10 }} onClick={() => setAiRooms(rs => [...rs, { name:"New Room", type:"bedroom", w:3, h:4 }])}>+ Add Room</button>
                </div>
              </div>
            </div>
            <div style={{ marginTop:24 }}>
              <button style={S.btn} onClick={runFull} disabled={analyzing}>
                {analyzing ? "⚙ Analysing..." : "⚙ Run Structural Analysis →"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* STEP 3: RESULTS */}
      {step === "results" && results && (
        <div style={{ flex:1, display:"flex", flexDirection:"column", overflow:"hidden" }}>
          {errors.length > 0 && (
            <div style={{ background:"#1a0a0a", borderBottom:"1px solid #3a1a1a", padding:"8px 24px", display:"flex", gap:10, alignItems:"center" }}>
              <span style={{ fontSize:11, color:"#d9534f" }}>⚠ {errors.filter(e=>e.severity==="error").length} error(s) · {errors.filter(e=>e.severity==="warning").length} warning(s)</span>
              <button style={{ ...S.btnGhost, fontSize:10, padding:"3px 10px" }} onClick={() => setActiveTab("errors")}>View issues →</button>
              <span style={{ marginLeft:"auto", fontSize:9, color:"#4a2020" }}>Click any value in the table below to edit without re-running</span>
            </div>
          )}
          {/* Tab bar */}
          <div style={{ background:"#0a0a0a", borderBottom:"1px solid #1a1a1a", display:"flex", overflowX:"auto", padding:"0 20px", flexShrink:0 }}>
            {Object.entries(TAB_LABELS).map(([k,v]) => (
              <div key={k} onClick={() => setActiveTab(k)}
                style={{ fontSize:10, padding:"9px 12px", borderBottom:`2px solid ${activeTab===k?"#c8a96e":"transparent"}`, color: activeTab===k?"#c8a96e":"#6a6050", cursor:"pointer", whiteSpace:"nowrap" }}>{v}</div>
            ))}
            {errors.length > 0 && (
              <div onClick={() => setActiveTab("errors")}
                style={{ fontSize:10, padding:"9px 12px", borderBottom:`2px solid ${activeTab==="errors"?"#d9534f":"transparent"}`, color: activeTab==="errors"?"#d9534f":"#5a2020", cursor:"pointer", whiteSpace:"nowrap" }}>
                ⚠ Issues ({errors.length})
              </div>
            )}
            <div onClick={() => setActiveTab("rooms")}
              style={{ fontSize:10, padding:"9px 12px", borderBottom:`2px solid ${activeTab==="rooms"?"#c8a96e":"transparent"}`, color: activeTab==="rooms"?"#c8a96e":"#6a6050", cursor:"pointer", whiteSpace:"nowrap" }}>
              📋 Room Schedule
            </div>
          </div>

          <div style={{ flex:1, overflowY:"auto", padding:"18px 28px" }}>
            {/* Result table */}
            {SECTIONS[activeTab] && (
              <div style={{ background:"#0d0d0d", border:"1px solid #1a1a1a", borderRadius:6, overflow:"hidden" }}>
                {SECTIONS[activeTab].map(key => {
                  const val = editedResults[key];
                  const isFail = String(val).includes("FAIL");
                  const isPass = String(val).toUpperCase() === "PASS" || String(val).includes("PASS");
                  return (
                    <div key={key} style={S.rrow}>
                      <div style={S.rk}>{key}</div>
                      <div style={S.rv}>
                        <input style={S.editable} value={val ?? ""} onChange={e => setEditedResults(prev => ({ ...prev, [key]:e.target.value }))} />
                        {isFail && <span style={S.badgeFail}>FAIL</span>}
                        {isPass && !isFail && <span style={S.badgeOk}>PASS</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            {/* Issues */}
            {activeTab === "errors" && (
              <div>
                <div style={{ fontFamily:"Georgia,serif", fontSize:18, color:"#c8a96e", marginBottom:14 }}>Structural Issues Detected</div>
                {errors.length === 0 && <div style={{ fontSize:12, color:"#4a6030" }}>✓ No structural issues detected.</div>}
                {errors.map((e,i) => (
                  <div key={i} style={{ ...S.card, borderLeft:`3px solid ${e.severity==="error"?"#d9534f":"#c8a96e"}`, borderRadius:"0 6px 6px 0" }}>
                    <div style={{ display:"flex", gap:8, marginBottom:8 }}>
                      <span style={e.severity==="error"?S.badgeFail:S.badgeWarn}>{e.code}</span>
                      <span style={e.severity==="error"?S.badgeFail:S.badgeWarn}>{e.severity.toUpperCase()}</span>
                      <span style={{ fontSize:10, color:"#8a8070" }}>{e.room}</span>
                    </div>
                    <div style={{ fontSize:12, color: e.severity==="error"?"#d9534f":"#c8a96e", marginBottom:8, fontWeight:500 }}>{e.issue}</div>
                    <div style={{ fontSize:11, color:"#8a8070", lineHeight:1.7, background:"#0a0a0a", padding:"8px 10px", borderRadius:3 }}>
                      <span style={{ color:"#5cb85c", marginRight:6 }}>REMEDY:</span>{e.remedy}
                    </div>
                  </div>
                ))}
              </div>
            )}
            {/* Room schedule */}
            {activeTab === "rooms" && (
              <div>
                <div style={{ fontFamily:"Georgia,serif", fontSize:18, color:"#c8a96e", marginBottom:14 }}>Room Schedule</div>
                {aiRooms.length === 0
                  ? <div style={{ fontSize:12, color:"#4a4030" }}>No rooms in schedule.</div>
                  : (
                    <div style={{ background:"#0d0d0d", border:"1px solid #1a1a1a", borderRadius:6, overflow:"hidden" }}>
                      <div style={{ display:"grid", gridTemplateColumns:"2fr 1fr 1fr 1fr 1fr", background:"#0a0a0a", borderBottom:"1px solid #1a1a1a", padding:"7px 12px", fontSize:9, color:"#6a6050", letterSpacing:"0.1em" }}>
                        <span>ROOM NAME</span><span>TYPE</span><span>WIDTH (m)</span><span>DEPTH (m)</span><span>AREA (m²)</span>
                      </div>
                      {aiRooms.map((r,i) => (
                        <div key={i} style={{ display:"grid", gridTemplateColumns:"2fr 1fr 1fr 1fr 1fr", padding:"7px 12px", borderBottom:"1px solid #111", fontSize:11, color:"#a09070" }}>
                          <span>{r.name}</span><span style={{ fontSize:10, color:"#6a6050" }}>{r.type}</span>
                          <span>{r.w}</span><span>{r.h}</span><span style={{ color:"#c8a96e" }}>{(r.w*r.h).toFixed(1)}</span>
                        </div>
                      ))}
                      <div style={{ display:"grid", gridTemplateColumns:"2fr 1fr 1fr 1fr 1fr", padding:"8px 12px", background:"#0f0f08", borderTop:"1px solid #2a2a1a", fontSize:11 }}>
                        <span style={{ color:"#c8a96e" }}>TOTAL</span><span/><span/><span/>
                        <span style={{ color:"#c8a96e" }}>{aiRooms.reduce((s,r)=>s+r.w*r.h,0).toFixed(1)} m²</span>
                      </div>
                    </div>
                  )
                }
              </div>
            )}
          </div>

          {/* Export bar */}
          <div style={{ background:"#0a0a0a", borderTop:"1px solid #1a1a1a", padding:"12px 24px", display:"flex", gap:10, alignItems:"center", flexShrink:0 }}>
            <button style={S.btnGreen} onClick={() => { exportCSV(editedResults, errors, params, aiRooms); showToast("CSV downloaded — go to sheets.new → File → Import", "ok"); }}>
              📊 Export to Google Sheets (CSV)
            </button>
            <button style={S.btnGhost} onClick={() => setStep("params")}>← Edit Parameters</button>
            <div style={{ marginLeft:"auto", fontSize:9, color:"#3a3020" }}>
              sheets.new → File → Import → Upload CSV
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div style={{ position:"fixed", bottom:24, right:24, padding:"11px 18px", borderRadius:4, fontSize:11, zIndex:999,
          background: toast.type==="ok"?"#1a3a1a":"#3a0a0a",
          border: `1px solid ${toast.type==="ok"?"#2d6a2d":"#6a2a2a"}`,
          color: toast.type==="ok"?"#5cb85c":"#d9534f" }}>
          {toast.msg}
        </div>
      )}
    </div>
  );
}
