"use client"

import { useState, useMemo, useRef, useEffect } from "react"
import { Maximize2, Minimize2, RefreshCw, X, Database, Globe, Search, ZoomIn, ZoomOut, Move, MousePointer2, Hand, Info } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { ScrollArea } from "@/components/ui/scroll-area"
import type { WatchlistEntry } from "@/lib/types"

interface EntityNode {
    id: string
    name: string
    type: string
    source: "database" | "ai_search"
    relationship?: string
    riskLevel?: "High" | "Medium" | "Low"
    details?: string
    sourceUrl?: string
    x: number
    y: number
}

interface EntityEdge {
    from: string
    to: string
    relationship: string
    color?: string
}

interface EntityGraphProps {
    centerEntity: WatchlistEntry
    linkedEntities: WatchlistEntry[]
    aiRelationships?: any[]
}

export function EntityRelationshipGraph({ centerEntity, linkedEntities, aiRelationships = [] }: EntityGraphProps) {
    const [isFullscreen, setIsFullscreen] = useState(false)
    const [selectedNode, setSelectedNode] = useState<EntityNode | null>(null)
    const [showInstructions, setShowInstructions] = useState(true)

    // Zoom and Pan State
    const [transform, setTransform] = useState({ x: 0, y: 0, k: 0.85 })
    const [isDragging, setIsDragging] = useState(false)
    const [lastMouse, setLastMouse] = useState({ x: 0, y: 0 })
    const svgRef = useRef<SVGSVGElement>(null)

    // Helper: Normalize names for comparison
    const normalize = (str: string) => str?.toLowerCase().replace(/[^a-z0-9]/g, "") || "";

    // Build nodes/edges with (0,0) as center
    const { nodes, edges } = useMemo(() => {
        const nodeList: EntityNode[] = []
        const edgeList: EntityEdge[] = []
        const centerId = "center-node"

        // 1. Center Node
        nodeList.push({
            id: centerId,
            name: centerEntity.entityName,
            type: centerEntity.entityType,
            source: "database",
            riskLevel: centerEntity.highRisk || centerEntity.blacklisted ? "High" : "Low",
            details: "Primary Subject",
            x: 0,
            y: 0
        })

        const dbNames = new Set(linkedEntities.map(e => normalize(e.entityName)));
        const dbCount = linkedEntities.length

        // Radii configuration
        const dbRadius = 320
        const aiRadius = 550

        // 3. Database nodes (Ring 1)
        linkedEntities.forEach((entity, i) => {
            const angle = (i / Math.max(1, dbCount)) * Math.PI * 2
            const x = Math.cos(angle) * dbRadius
            const y = Math.sin(angle) * dbRadius

            nodeList.push({
                id: entity.id,
                name: entity.entityName,
                type: entity.entityType,
                source: "database",
                riskLevel: entity.highRisk ? "High" : "Low",
                details: "Verified internal watchlist record",
                sourceUrl: entity.sourceUrl || "",
                x,
                y
            })

            edgeList.push({
                from: centerId,
                to: entity.id,
                relationship: "Database Match",
                color: "#0ea5a4" // Teal
            })
        })

        // 4. Filter & Process AI results
        const filteredAi = (aiRelationships || []).filter((r: any) => {
            if (!r || !r.name) return false
            const combined = (r.name + " " + (r.details || "")).toLowerCase()
            const generic = ["potential", "possible", "unknown", "no public", "not found"]
            if (generic.some(g => combined.includes(g))) return false
            if (r.name.length < 3) return false
            if (dbNames.has(normalize(r.name))) return false;
            return true
        })

        // 5. AI Nodes (Ring 2)
        filteredAi.forEach((rel: any, i: number) => {
            const offset = i + 0.5
            const angle = (offset / Math.max(1, filteredAi.length)) * Math.PI * 2
            const x = Math.cos(angle) * aiRadius
            const y = Math.sin(angle) * aiRadius

            const nodeId = `ai-${i}`

            nodeList.push({
                id: nodeId,
                name: rel.name,
                type: rel.type || "Associate",
                source: "ai_search",
                relationship: rel.relationship,
                riskLevel: rel.riskLevel || "Medium",
                details: rel.details || rel.relationship || "Web-discovered relationship",
                sourceUrl: rel.sourceUrl,
                x,
                y
            })

            edgeList.push({
                from: centerId,
                to: nodeId,
                relationship: rel.relationship || "Associate",
                color: "#a855f7" // Purple
            })
        })

        return { nodes: nodeList, edges: edgeList }
    }, [centerEntity, linkedEntities, aiRelationships])

    // --- Interaction Handlers ---

    const handleInteraction = () => {
        if (showInstructions) setShowInstructions(false)
    }

    const handleWheel = (e: React.WheelEvent) => {
        handleInteraction()
        e.stopPropagation();
        const zoomSensitivity = 0.001
        const newScale = Math.min(Math.max(0.3, transform.k - e.deltaY * zoomSensitivity), 3)
        setTransform(prev => ({ ...prev, k: newScale }))
    }

    const handleMouseDown = (e: React.MouseEvent) => {
        handleInteraction()
        setIsDragging(true)
        setLastMouse({ x: e.clientX, y: e.clientY })
    }

    const handleMouseMove = (e: React.MouseEvent) => {
        if (!isDragging) return
        const dx = e.clientX - lastMouse.x
        const dy = e.clientY - lastMouse.y
        setTransform(prev => ({ ...prev, x: prev.x + dx, y: prev.y + dy }))
        setLastMouse({ x: e.clientX, y: e.clientY })
    }

    const handleMouseUp = () => setIsDragging(false)

    const zoomIn = () => { handleInteraction(); setTransform(p => ({ ...p, k: Math.min(p.k + 0.2, 3) })) }
    const zoomOut = () => { handleInteraction(); setTransform(p => ({ ...p, k: Math.max(p.k - 0.2, 0.3) })) }
    const centerView = () => { handleInteraction(); setTransform({ x: 0, y: 0, k: 0.85 }) }

    const wrapperClass = `${isFullscreen ? "fixed inset-0 z-50 bg-background" : "relative"} flex flex-col h-full rounded-xl border border-border/40 bg-slate-50 dark:bg-neutral-900 overflow-hidden transition-all duration-300 group select-none`

    const openGoogleSearch = (name?: string) => {
        if (!name) return
        const q = encodeURIComponent(name)
        window.open(`https://www.google.com/search?q=${q}`, "_blank")
    }

    const runEDD = (name?: string) => {
        if (!name) return
        const q = encodeURIComponent(`${name} due diligence`)
        window.open(`https://www.google.com/search?q=${q}`, "_blank")
    }

    return (
        <div className={wrapperClass}>

            {/* --- TOP BAR: Stats & Fullscreen --- */}
            <div className="absolute top-4 left-4 z-10 flex gap-2">
                <Badge variant="outline" className="gap-2 bg-white/90 dark:bg-black/90 backdrop-blur shadow-sm border-[#0ea5a4]/30 text-[#0ea5a4] px-3 py-1.5">
                    <Database className="h-3.5 w-3.5" />
                    {linkedEntities.length} Verified
                </Badge>
                <Badge variant="outline" className="gap-2 bg-white/90 dark:bg-black/90 backdrop-blur shadow-sm border-purple-500/30 text-purple-600 px-3 py-1.5">
                    <Globe className="h-3.5 w-3.5" />
                    {aiRelationships?.length || 0} Web Leads
                </Badge>
            </div>

            <div className="absolute top-4 right-4 z-10 flex flex-col gap-2">
                <Button variant="secondary" size="icon" className="h-9 w-9 shadow-sm bg-white dark:bg-neutral-800" onClick={() => setIsFullscreen(!isFullscreen)}>
                    {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
                </Button>
            </div>

            {/* --- CONTROLS: Zoom --- */}
            <div className="absolute bottom-6 right-6 z-10 flex flex-col gap-1.5 bg-white/90 dark:bg-neutral-800/90 backdrop-blur p-1.5 rounded-lg border shadow-lg">
                <Button variant="ghost" size="icon" className="h-8 w-8 hover:bg-slate-100 dark:hover:bg-neutral-700" onClick={zoomIn}><ZoomIn className="h-4 w-4" /></Button>
                <Button variant="ghost" size="icon" className="h-8 w-8 hover:bg-slate-100 dark:hover:bg-neutral-700" onClick={zoomOut}><ZoomOut className="h-4 w-4" /></Button>
                <div className="h-px bg-border my-0.5" />
                <Button variant="ghost" size="icon" className="h-8 w-8 hover:bg-slate-100 dark:hover:bg-neutral-700" onClick={centerView}><Move className="h-4 w-4" /></Button>
            </div>

            {/* --- FUN INSTRUCTION OVERLAY (New & Improved) --- */}
            {showInstructions && (
                <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/30 backdrop-blur-[3px] transition-all duration-500">
                    <div className="bg-white dark:bg-neutral-900 p-8 rounded-3xl shadow-2xl border border-white/20 dark:border-white/10 max-w-sm text-center animate-in zoom-in-95 duration-300">
                        <div className="text-5xl mb-4 animate-bounce">🕵️‍♂️</div>
                        <h3 className="text-xl font-bold mb-2 text-foreground">Investigation Mode</h3>
                        <p className="text-sm text-muted-foreground mb-8 leading-relaxed">
                            Navigate the relationship graph to uncover hidden connections and AML risks.
                        </p>

                        <div className="grid grid-cols-3 gap-4 mb-8">
                            <div className="flex flex-col items-center gap-2 group cursor-pointer" onClick={() => setShowInstructions(false)}>
                                <div className="h-12 w-12 rounded-2xl bg-blue-50 dark:bg-blue-900/30 flex items-center justify-center text-blue-600 group-hover:scale-110 transition-transform">
                                    <Hand className="h-6 w-6" />
                                </div>
                                <span className="text-xs font-semibold text-muted-foreground">Drag to Pan</span>
                            </div>
                            <div className="flex flex-col items-center gap-2 group cursor-pointer" onClick={() => setShowInstructions(false)}>
                                <div className="h-12 w-12 rounded-2xl bg-purple-50 dark:bg-purple-900/30 flex items-center justify-center text-purple-600 group-hover:scale-110 transition-transform">
                                    <Search className="h-6 w-6" />
                                </div>
                                <span className="text-xs font-semibold text-muted-foreground">Scroll Zoom</span>
                            </div>
                            <div className="flex flex-col items-center gap-2 group cursor-pointer" onClick={() => setShowInstructions(false)}>
                                <div className="h-12 w-12 rounded-2xl bg-green-50 dark:bg-green-900/30 flex items-center justify-center text-green-600 group-hover:scale-110 transition-transform">
                                    <MousePointer2 className="h-6 w-6" />
                                </div>
                                <span className="text-xs font-semibold text-muted-foreground">Click Nodes</span>
                            </div>
                        </div>

                        <Button
                            onClick={() => setShowInstructions(false)}
                            className="w-full rounded-xl h-11 text-base font-semibold shadow-lg shadow-primary/20 hover:scale-[1.02] transition-all"
                        >
                            Start Investigating
                        </Button>
                    </div>
                </div>
            )}

            {/* --- GRAPH CANVAS --- */}
            <div
                className="flex-1 w-full h-full cursor-grab active:cursor-grabbing"
                onMouseDown={handleMouseDown}
                onMouseMove={handleMouseMove}
                onMouseUp={handleMouseUp}
                onMouseLeave={handleMouseUp}
                onWheel={handleWheel}
            >
                <svg
                    ref={svgRef}
                    className="w-full h-full"
                    viewBox="-1200 -900 2400 1800"
                    preserveAspectRatio="xMidYMid meet"
                >
                    <g transform={`translate(${transform.x * 2}, ${transform.y * 2}) scale(${transform.k})`}>

                        {/* Edges Layer */}
                        {edges.map((edge, i) => {
                            const fromNode = nodes.find(n => n.id === edge.from)
                            const toNode = nodes.find(n => n.id === edge.to)
                            if (!fromNode || !toNode) return null
                            const isAI = edge.color === "#a855f7"

                            return (
                                <g key={`edge-${i}`} className="pointer-events-none">
                                    <line
                                        x1={fromNode.x}
                                        y1={fromNode.y}
                                        x2={toNode.x}
                                        y2={toNode.y}
                                        stroke={edge.color}
                                        strokeWidth={isAI ? "1.5" : "2.5"}
                                        strokeDasharray={isAI ? "6 4" : "0"}
                                        opacity={isAI ? "0.4" : "0.7"}
                                    />
                                </g>
                            )
                        })}

                        {/* Nodes Layer */}
                        {nodes.map((node) => {
                            const isCenter = node.id === "center-node"
                            const width = isCenter ? 360 : 260
                            const height = isCenter ? 140 : 85
                            const x = node.x - width / 2
                            const y = node.y - height / 2

                            return (
                                <g
                                    key={node.id}
                                    onClick={(e) => { e.stopPropagation(); handleInteraction(); setSelectedNode(node); }}
                                    className="cursor-pointer transition-all duration-200"
                                    style={{ transformOrigin: `${node.x}px ${node.y}px` }}
                                >
                                    <foreignObject x={x} y={y} width={width} height={height} className="overflow-visible">
                                        <div
                                            className={`
                                                w-full h-full flex flex-col justify-center px-5 py-3
                                                transition-all duration-300 hover:scale-[1.02] hover:shadow-xl
                                                ${isCenter
                                                    // FIX: Explicit text colors for Center Node to avoid "White text on Light Blue"
                                                    ? 'bg-gradient-to-br from-blue-50 to-blue-100 dark:from-blue-950 dark:to-slate-900 border-2 border-blue-500 dark:border-blue-400 rounded-2xl shadow-xl'
                                                    : node.source === 'database'
                                                        ? 'bg-white border-l-4 border-l-[#0ea5a4] border-y border-r border-slate-200 rounded-lg shadow-sm'
                                                        : 'bg-white border-l-4 border-l-purple-500 border-dashed border-y border-r border-slate-200 rounded-lg shadow-sm opacity-90'
                                                }
                                                ${!isCenter && 'dark:bg-neutral-800 dark:border-neutral-700'}
                                            `}
                                        >
                                            <div className="flex justify-between items-center mb-1">
                                                <span className={`text-[10px] uppercase font-bold tracking-widest ${isCenter ? 'text-blue-600 dark:text-blue-400' : 'text-slate-400'}`}>
                                                    {isCenter ? "Primary Entity" : node.relationship || node.type}
                                                </span>
                                                {node.riskLevel === "High" && (
                                                    <div className="h-2 w-2 rounded-full bg-red-500 animate-pulse" />
                                                )}
                                            </div>

                                            {/* FIX: Explicitly set text-blue-900 for Light Mode Center Node to ensure readability */}
                                            <div className={`
                                                font-bold truncate leading-tight
                                                ${isCenter
                                                    ? 'text-xl text-blue-900 dark:text-white'
                                                    : 'text-sm text-slate-900 dark:text-slate-100'
                                                }
                                            `}>
                                                {node.name}
                                            </div>

                                            {isCenter && (
                                                <div className="mt-2 text-xs text-blue-700 dark:text-blue-300 font-medium bg-blue-200/50 dark:bg-blue-900/50 px-2 py-1 rounded inline-block w-max">
                                                    {node.type} • {node.details}
                                                </div>
                                            )}
                                            {!isCenter && node.riskLevel === "High" && (
                                                <div className="mt-1.5 text-[10px] font-bold text-red-600 bg-red-50 dark:bg-red-900/20 inline-block px-1.5 py-0.5 rounded w-max">
                                                    High Risk Detected
                                                </div>
                                            )}
                                        </div>
                                    </foreignObject>
                                </g>
                            )
                        })}
                    </g>
                </svg>
            </div>

            {/* --- LEGEND (Bottom Left) --- */}
            <div className="absolute bottom-6 left-6 z-10">
                <div className="bg-white/95 dark:bg-neutral-900/95 backdrop-blur border border-border/40 rounded-xl p-4 shadow-xl w-64">
                    <h4 className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground mb-3">Relationship Types</h4>
                    <div className="space-y-3">
                        <div className="flex items-start gap-3">
                            <div className="w-1 h-8 bg-[#0ea5a4] rounded-full"></div>
                            <div>
                                <p className="text-xs font-bold text-foreground">Database Record</p>
                                <p className="text-[10px] text-muted-foreground leading-tight">Verified entity found in internal watchlist.</p>
                            </div>
                        </div>
                        <div className="flex items-start gap-3">
                            <div className="w-1 h-8 bg-purple-500 rounded-full opacity-60"></div>
                            <div>
                                <p className="text-xs font-bold text-foreground">AI Discovery</p>
                                <p className="text-[10px] text-muted-foreground leading-tight">Potential link found via public web search.</p>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* --- DETAILS SLIDEOUT (Right) --- */}
            {selectedNode && (
                <div className="absolute right-0 top-0 bottom-0 w-[400px] bg-white dark:bg-neutral-900 border-l border-border/40 shadow-2xl z-30 flex flex-col animate-in slide-in-from-right-10 duration-300">
                    <div className="h-1.5 w-full bg-gradient-to-r from-blue-500 to-purple-500" />

                    <div className="p-6 border-b flex justify-between items-start bg-slate-50/50 dark:bg-neutral-800/50">
                        <div className="space-y-1">
                            <Badge variant="outline" className={`mb-2 ${selectedNode.source === 'database' ? 'border-teal-500 text-teal-700 bg-teal-50 dark:bg-teal-900/30 dark:text-teal-300' : 'border-purple-500 text-purple-700 bg-purple-50 dark:bg-purple-900/30 dark:text-purple-300'}`}>
                                {selectedNode.source === 'database' ? 'Verified Record' : 'Web Discovery'}
                            </Badge>
                            <h3 className="font-bold text-2xl text-slate-900 dark:text-white leading-tight">{selectedNode.name}</h3>
                            <p className="text-xs font-bold text-muted-foreground uppercase tracking-widest">{selectedNode.type}</p>
                        </div>
                        <Button variant="ghost" size="icon" className="h-8 w-8 -mr-2" onClick={() => setSelectedNode(null)}>
                            <X className="h-5 w-5" />
                        </Button>
                    </div>

                    <ScrollArea className="flex-1 p-6">
                        <div className="space-y-8">

                            {/* Risk Section */}
                            <div className={`p-4 rounded-xl border ${selectedNode.riskLevel === 'High' ? 'bg-red-50 border-red-200 dark:bg-red-900/10 dark:border-red-900/30' : 'bg-slate-50 border-slate-200 dark:bg-neutral-800 dark:border-neutral-700'}`}>
                                <div className="flex items-center gap-2 mb-2">
                                    <div className={`h-2.5 w-2.5 rounded-full ${selectedNode.riskLevel === 'High' ? 'bg-red-500' : 'bg-green-500'}`} />
                                    <span className="text-sm font-bold uppercase text-slate-700 dark:text-slate-300">{selectedNode.riskLevel || "Normal"} Risk Level</span>
                                </div>
                                <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                                    {selectedNode.details || "No specific details available."}
                                </p>
                            </div>

                            {/* Actions */}
                            <div className="space-y-3">
                                <h4 className="text-xs font-bold uppercase text-slate-400 tracking-widest">Investigative Actions</h4>

                                {selectedNode.source === "ai_search" && (
                                    <Button className="w-full justify-start gap-3 h-12 text-sm font-medium border-slate-200 dark:border-neutral-700 dark:text-slate-300" variant="outline" onClick={() => openGoogleSearch(selectedNode.name)}>
                                        <div className="h-6 w-6 rounded-full bg-blue-100 dark:bg-blue-900/50 flex items-center justify-center text-blue-600 dark:text-blue-400">
                                            <Search className="w-3.5 h-3.5" />
                                        </div>
                                        Perform Google Search
                                    </Button>
                                )}

                                <Button
                                    className="w-full justify-start gap-3 h-12 text-sm font-medium border-slate-200 dark:border-neutral-700 dark:text-slate-300"
                                    variant="outline"
                                    onClick={() => runEDD(selectedNode.name)}
                                >
                                    <div className="h-6 w-6 rounded-full bg-teal-100 dark:bg-teal-900/50 flex items-center justify-center text-teal-600 dark:text-teal-400">
                                        <RefreshCw className="w-3.5 h-3.5" />
                                    </div>
                                    Run Enhanced Due Diligence (EDD)
                                </Button>
                            </div>

                            {/* Meta Info */}
                            {selectedNode.sourceUrl && (
                                <div className="space-y-2">
                                    <h4 className="text-xs font-bold uppercase text-slate-400 tracking-widest">Source Reference</h4>
                                    <a href={selectedNode.sourceUrl} target="_blank" className="text-sm text-blue-600 dark:text-blue-400 hover:underline break-all block bg-blue-50/50 dark:bg-blue-900/20 p-3 rounded-lg border border-blue-100 dark:border-blue-900/30">
                                        {selectedNode.sourceUrl}
                                    </a>
                                </div>
                            )}
                        </div>
                    </ScrollArea>

                    <div className="p-4 bg-slate-50 dark:bg-neutral-800 border-t border-border/40 text-[10px] text-slate-400 text-center">
                        <Info className="h-3 w-3 inline mr-1 -mt-0.5" />
                        AI-generated insights. Verify all connections before filing STRs.
                    </div>
                </div>
            )}
        </div>
    )
}