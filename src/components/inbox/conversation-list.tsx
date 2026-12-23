"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  CONVERSATION_SELECT,
  matchesContactFilters,
  normalizeConversations,
} from "@/lib/inbox/conversations";
import { applyInboxFilter, type InboxFilter } from "@/lib/inbox/inbox-filters";
import { computeSlaState, isSlaOverdue } from "@/lib/inbox/productivity";
import { LeadTempBadge } from "./lead-temp-badge";
import { cn } from "@/lib/utils";
import type { Conversation, ConversationStatus, Tag, WhatsAppConfigSummary } from "@/types";
import { Search, ChevronDown, X, Phone, Clock, AlertTriangle, Star } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ScrollArea } from "@/components/ui/scroll-area";

interface ConversationListProps {
  activeConversationId: string | null;
  onSelect: (conversation: Conversation) => void;
  conversations: Conversation[];
  onConversationsLoaded: (conversations: Conversation[]) => void;
  /**
   * Increment to force the fetch effect below to refire. The parent
   * bumps this on realtime reconnect / tab visibility → visible so the
   * list catches up on any events sent while the WS was disconnected
   * or the tab was throttled. Optional so existing callers keep working.
   */
  resyncToken?: number;
  initialFilter?: InboxFilter;
}

const STATUS_COLORS: Record<ConversationStatus, string> = {
  open: "bg-primary",
  pending: "bg-amber-500",
  closed: "bg-muted-foreground",
};


export function ConversationList({
  activeConversationId,
  onSelect,
  conversations,
  onConversationsLoaded,
  resyncToken = 0,
  initialFilter = "all",
}: ConversationListProps) {
  const t = useTranslations("Inbox.conversationList");
  
  const FILTER_OPTIONS: { label: string; value: InboxFilter }[] = useMemo(() => [
    { label: t("filterAll"), value: "all" },
    { label: t("filterUnread"), value: "unread" },
    { label: t("filterWaiting"), value: "waiting" },
    { label: t("filterUnassigned"), value: "unassigned" },
    { label: t("filterExpiring"), value: "expiring" },
    { label: "SLA Overdue", value: "sla_overdue" },
    { label: t("filterOpen"), value: "open" },
    { label: t("filterPending"), value: "pending" },
    { label: t("filterClosed"), value: "closed" },
  ], [t]);

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<InboxFilter>(initialFilter);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  const [loading, setLoading] = useState(true);
  // Contact-based filters (issue #272). Tags use OR logic (a conversation
  // matches if its contact carries any selected tag), consistent with
  // Broadcast audience filtering. Company is an exact match on the field.
  const [tags, setTags] = useState<Tag[]>([]);
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);
  const [selectedCompany, setSelectedCompany] = useState<string | null>(null);
  const [whatsappConfigs, setWhatsappConfigs] = useState<WhatsAppConfigSummary[]>([]);
  const [selectedConfigId, setSelectedConfigId] = useState<string | null>(null);
  const [numberSearch, setNumberSearch] = useState("");
  const [leadTempFilter, setLeadTempFilter] = useState<"all" | "hot" | "warm" | "cold">("all");
  const [channelFilter, setChannelFilter] = useState<"all" | "whatsapp" | "instagram" | "messenger">("all");

  const onConversationsLoadedRef = useRef(onConversationsLoaded);
  useEffect(() => {
    onConversationsLoadedRef.current = onConversationsLoaded;
  });

  useEffect(() => {
    const supabase = createClient();
    let cancelled = false;

    (async () => {
      const { data, error } = await supabase
        .from("conversations")
        .select(CONVERSATION_SELECT)
        .order("last_message_at", { ascending: false });

      if (cancelled) return;

      if (error) {
        console.error("Failed to fetch conversations:", {
          message: error.message,
          details: error.details,
          hint: error.hint,
          code: error.code,
        });
        setLoading(false);
        return;
      }

      onConversationsLoadedRef.current(normalizeConversations(data ?? []));
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [resyncToken]);

  useEffect(() => {
    const supabase = createClient();
    let cancelled = false;
    (async () => {
      const { data } = await supabase.from("tags").select("*").order("name");
      if (!cancelled && data) setTags(data as Tag[]);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/whatsapp/config?limit=200", { cache: "no-store" });
        const data = await res.json();
        if (!cancelled && Array.isArray(data?.configs)) {
          setWhatsappConfigs(data.configs as WhatsAppConfigSummary[]);
        }
      } catch {
        // Non-fatal: filter falls back to conversation-embedded configs
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [resyncToken]);

  const companies = useMemo(() => {
    const set = new Set<string>();
    for (const c of conversations) {
      const co = c.contact?.company?.trim();
      if (co) set.add(co);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [conversations]);

  const tagsById = useMemo(() => {
    const m = new Map<string, Tag>();
    for (const t of tags) m.set(t.id, t);
    return m;
  }, [tags]);

  const filteredNumberOptions = useMemo(() => {
    const q = numberSearch.trim().toLowerCase();
    if (!q) return whatsappConfigs;
    return whatsappConfigs.filter((cfg) =>
      [cfg.label, cfg.display_phone_number ?? "", cfg.phone_number_id]
        .join(" ")
        .toLowerCase()
        .includes(q)
    );
  }, [whatsappConfigs, numberSearch]);

  const selectedConfig = useMemo(
    () => whatsappConfigs.find((c) => c.id === selectedConfigId) ?? null,
    [whatsappConfigs, selectedConfigId]
  );

  const filtered = useMemo(() => {
    let result = applyInboxFilter(conversations, filter, now);

    if (selectedConfigId !== null) {
      result = result.filter((c) => c.whatsapp_config_id === selectedConfigId);
    }

    if (leadTempFilter !== "all") {
      result = result.filter((c) => c.lead_temperature === leadTempFilter);
    }

    if (channelFilter !== "all") {
      result = result.filter((c) => (c.channel ?? "whatsapp") === channelFilter);
    }

    if (selectedTagIds.length > 0 || selectedCompany !== null) {
      result = result.filter((c) =>
        matchesContactFilters(c, {
          tagIds: selectedTagIds,
          company: selectedCompany,
        })
      );
    }

    if (search.trim()) {
      const q = search.toLowerCase();
      result = result.filter((c) => {
        const name = c.contact?.name?.toLowerCase() ?? "";
        const phone = c.contact?.phone?.toLowerCase() ?? "";
        const lastMsg = c.last_message_text?.toLowerCase() ?? "";
        return name.includes(q) || phone.includes(q) || lastMsg.includes(q);
      });
    }

    return result;
  }, [conversations, filter, now, search, selectedTagIds, selectedCompany, selectedConfigId, leadTempFilter, channelFilter]);

  const toggleTag = useCallback((id: string) => {
    setSelectedTagIds((prev) =>
      prev.includes(id) ? prev.filter((t) => t !== id) : [...prev, id]
    );
  }, []);

  const clearContactFilters = useCallback(() => {
    setSelectedTagIds([]);
    setSelectedCompany(null);
    setSelectedConfigId(null);
  }, []);

  const hasContactFilters =
    selectedTagIds.length > 0 || selectedCompany !== null || selectedConfigId !== null;

  const handleSearchChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      setSearch(e.target.value);
    },
    []
  );

  const handleSelect = useCallback(
    (conv: Conversation) => {
      onSelect(conv);
    },
    [onSelect]
  );

  const activeFilter = FILTER_OPTIONS.find((o) => o.value === filter);
  const overdueCount = useMemo(
    () => conversations.filter((c) => isSlaOverdue(c, now)).length,
    [conversations, now],
  );

  return (
    // w-full on mobile so the list occupies the whole viewport when it's
    // the single pane showing; fixed 320px on desktop where it shares the
    // row with the thread + contact sidebar.
    <div className="flex h-full w-full flex-col border-r border-border bg-card lg:w-80">
      {/* Search + Filter */}
      <div className="space-y-2 border-b border-border p-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={handleSearchChange}
            placeholder={t("searchPlaceholder")}
            className="border-border bg-muted pl-9 text-sm text-foreground placeholder-muted-foreground focus:border-primary/50"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <DropdownMenu>
            <DropdownMenuTrigger className="inline-flex items-center justify-center h-7 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground rounded-md hover:bg-muted">
                {activeFilter?.label ?? t("filterAll")}
                <ChevronDown className="h-3 w-3" />
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="start"
              className="border-border bg-popover"
            >
              {FILTER_OPTIONS.map((opt) => (
                <DropdownMenuItem
                  key={opt.value}
                  onClick={() => setFilter(opt.value)}
                  className={cn(
                    "text-sm",
                    filter === opt.value
                      ? "text-primary"
                      : "text-popover-foreground"
                  )}
                >
                  {opt.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          <button
            type="button"
            onClick={() =>
              setFilter((prev) => (prev === "sla_overdue" ? "all" : "sla_overdue"))
            }
            className={cn(
              "inline-flex h-6 items-center gap-1 rounded-full border px-2 text-[10px] font-medium transition-colors",
              filter === "sla_overdue"
                ? "border-red-500/50 bg-red-500/15 text-red-400"
                : overdueCount > 0
                  ? "border-red-500/30 bg-red-500/10 text-red-400 hover:bg-red-500/15"
                  : "border-border bg-muted/40 text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <AlertTriangle className="h-2.5 w-2.5" />
            SLA Overdue
            {overdueCount > 0 && (
              <span className="ml-0.5 rounded-full bg-red-500/20 px-1 text-[9px] font-bold">
                {overdueCount}
              </span>
            )}
          </button>

          <select
            aria-label="Lead temperature filter"
            value={leadTempFilter}
            onChange={(e) =>
              setLeadTempFilter(e.target.value as "all" | "hot" | "warm" | "cold")
            }
            className="h-6 rounded-full border border-border bg-muted/40 px-2 text-[10px] font-medium text-foreground outline-none hover:bg-muted focus:border-primary/50"
          >
            <option value="all">Lead: All</option>
            <option value="hot">Hot</option>
            <option value="warm">Warm</option>
            <option value="cold">Cold</option>
          </select>

          <select
            aria-label="Channel filter"
            value={channelFilter}
            onChange={(e) =>
              setChannelFilter(e.target.value as "all" | "whatsapp" | "instagram" | "messenger")
            }
            className="h-6 rounded-full border border-border bg-muted/40 px-2 text-[10px] font-medium text-foreground outline-none hover:bg-muted focus:border-primary/50"
          >
            <option value="all">All Channels</option>
            <option value="whatsapp">WhatsApp</option>
            <option value="instagram">Instagram</option>
            <option value="messenger">Messenger</option>
          </select>

          {tags.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger
                className={cn(
                  "inline-flex items-center justify-center h-7 gap-1 px-2 text-xs rounded-md hover:bg-muted",
                  selectedTagIds.length > 0
                    ? "text-primary"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {t("tags")}
                {selectedTagIds.length > 0 && (
                  <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
                    {selectedTagIds.length}
                  </span>
                )}
                <ChevronDown className="h-3 w-3" />
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="start"
                className="max-h-64 w-56 border-border bg-popover"
              >
                {tags.map((t) => (
                  <DropdownMenuCheckboxItem
                    key={t.id}
                    checked={selectedTagIds.includes(t.id)}
                    onCheckedChange={() => toggleTag(t.id)}
                    className="text-sm text-popover-foreground"
                  >
                    <span className="flex items-center gap-2">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: t.color }}
                      />
                      <span className="truncate">{t.name}</span>
                    </span>
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}

          {companies.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger
                className={cn(
                  "inline-flex max-w-40 items-center justify-center h-7 gap-1 px-2 text-xs rounded-md hover:bg-muted",
                  selectedCompany
                    ? "text-primary"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <span className="truncate">{selectedCompany ?? t("company")}</span>
                <ChevronDown className="h-3 w-3 shrink-0" />
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="start"
                className="max-h-64 w-56 border-border bg-popover"
              >
                <DropdownMenuItem
                  onClick={() => setSelectedCompany(null)}
                  className={cn(
                    "text-sm",
                    selectedCompany === null
                      ? "text-primary"
                      : "text-popover-foreground"
                  )}
                >
                  {t("allCompanies")}
                </DropdownMenuItem>
                {companies.map((co) => (
                  <DropdownMenuItem
                    key={co}
                    onClick={() => setSelectedCompany(co)}
                    className={cn(
                      "text-sm",
                      selectedCompany === co
                        ? "text-primary"
                        : "text-popover-foreground"
                    )}
                  >
                    <span className="truncate">{co}</span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          {whatsappConfigs.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger
                className={cn(
                  "inline-flex max-w-44 items-center justify-center h-7 gap-1 px-2 text-xs rounded-md hover:bg-muted",
                  selectedConfigId
                    ? "text-primary"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Phone className="h-3 w-3 shrink-0" />
                <span className="truncate">
                  {selectedConfig?.label ?? "All Numbers"}
                </span>
                <ChevronDown className="h-3 w-3 shrink-0" />
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="start"
                className="w-64 border-border bg-popover p-1"
              >
                <div className="p-1 pb-1.5 border-b border-border/60">
                  <div className="relative">
                    <Search className="absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={numberSearch}
                      onChange={(e) => setNumberSearch(e.target.value)}
                      onKeyDown={(e) => e.stopPropagation()}
                      placeholder="Filter numbers..."
                      className="h-7 pl-7 text-xs bg-muted border-border"
                    />
                  </div>
                </div>
                <div className="max-h-56 overflow-y-auto pt-1">
                  <DropdownMenuItem
                    onClick={() => setSelectedConfigId(null)}
                    className={cn(
                      "text-xs",
                      selectedConfigId === null
                        ? "text-primary font-medium"
                        : "text-popover-foreground"
                    )}
                  >
                    All Numbers
                  </DropdownMenuItem>
                  {filteredNumberOptions.map((cfg) => (
                    <DropdownMenuItem
                      key={cfg.id}
                      onClick={() => setSelectedConfigId(cfg.id)}
                      className={cn(
                        "flex flex-col items-start gap-0.5 text-xs",
                        selectedConfigId === cfg.id
                          ? "text-primary font-medium"
                          : "text-popover-foreground"
                      )}
                    >
                      <span className="truncate w-full">{cfg.label}</span>
                      <span className="text-[10px] text-muted-foreground font-mono truncate w-full">
                        {cfg.display_phone_number || cfg.phone_number_id}
                      </span>
                    </DropdownMenuItem>
                  ))}
                  {filteredNumberOptions.length === 0 && (
                    <p className="px-2 py-2 text-[11px] text-muted-foreground">
                      No matching numbers
                    </p>
                  )}
                </div>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>

        {hasContactFilters && (
          <div className="flex flex-wrap items-center gap-1">
            {selectedConfig && (
              <button
                onClick={() => setSelectedConfigId(null)}
                className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 text-[11px] text-emerald-400 hover:bg-emerald-500/20"
              >
                <Phone className="h-2.5 w-2.5 shrink-0" />
                <span className="max-w-24 truncate">{selectedConfig.label}</span>
                <X className="h-3 w-3" />
              </button>
            )}
            {selectedTagIds.map((id) => {
              const tag = tagsById.get(id);
              return (
                <button
                  key={id}
                  onClick={() => toggleTag(id)}
                  className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] text-foreground hover:bg-muted/70"
                >
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ backgroundColor: tag?.color ?? "var(--muted-foreground)" }}
                  />
                  <span className="max-w-24 truncate">{tag?.name ?? t("tags")}</span>
                  <X className="h-3 w-3" />
                </button>
              );
            })}
            {selectedCompany && (
              <button
                onClick={() => setSelectedCompany(null)}
                className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] text-foreground hover:bg-muted/70"
              >
                <span className="max-w-24 truncate">{selectedCompany}</span>
                <X className="h-3 w-3" />
              </button>
            )}
            <button
              onClick={clearContactFilters}
              className="px-1 text-[11px] text-muted-foreground hover:text-foreground"
            >
              {t("clearAll")}
            </button>
          </div>
        )}
      </div>

      {/* Conversation Items.
          `min-h-0` is load-bearing: a flex child defaults to
          min-height:auto, so without it this ScrollArea grows to fit
          every conversation instead of shrinking to the remaining
          space — the list then overflows and gets clipped by the
          parent's overflow-hidden with no scrollbar (issue #229). */}
      <ScrollArea className="min-h-0 flex-1">
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-4 py-12 text-center">
            <p className="text-sm text-muted-foreground">{t("noConversations")}</p>
          </div>
        ) : (
          <div className="flex flex-col">
            {filtered.map((conv) => (
              <ConversationItem
                key={conv.id}
                conversation={conv}
                isActive={conv.id === activeConversationId}
                onSelect={handleSelect}
                now={now}
                t={t}
              />
            ))}
          </div>
        )}
      </ScrollArea>
    </div>
  );
}

interface ConversationItemProps {
  conversation: Conversation;
  isActive: boolean;
  onSelect: (conversation: Conversation) => void;
  now: number;
  t: ReturnType<typeof useTranslations>;
}

function ConversationItem({
  conversation,
  isActive,
  onSelect,
  now,
  t,
}: ConversationItemProps) {
  const contact = conversation.contact;
  const displayName = contact?.name || contact?.phone || t("unknown");
  const initials = displayName.charAt(0).toUpperCase();

  const handleClick = useCallback(() => {
    onSelect(conversation);
  }, [onSelect, conversation]);

  const timeAgo = conversation.last_message_at
    ? formatDistanceToNow(new Date(conversation.last_message_at), {
        addSuffix: false,
      })
    : "";

  const sla = computeSlaState(conversation, now);

  return (
    <button
      onClick={handleClick}
      className={cn(
        "flex w-full items-start gap-3 px-3 py-3 text-left transition-colors hover:bg-muted/50",
        isActive && "border-l-2 border-primary bg-muted/70"
      )}
    >
      {/* Avatar */}
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-medium text-foreground">
        {contact?.avatar_url ? (
          <img
            src={contact.avatar_url}
            alt={displayName}
            className="h-10 w-10 rounded-full object-cover"
          />
        ) : (
          initials
        )}
      </div>

      {/* Content */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate text-sm font-medium text-foreground">
            {displayName}
          </span>
          <span className="shrink-0 text-[10px] text-muted-foreground">{timeAgo}</span>
        </div>
        {(conversation.whatsapp_config ||
          (conversation.channel && conversation.channel !== "whatsapp") ||
          sla.status !== "none" ||
          conversation.csat_score ||
          conversation.lead_temperature) && (
          <div className="mt-0.5 flex flex-wrap items-center gap-1">
            {conversation.channel === "instagram" && (
              <span className="inline-flex items-center rounded border border-pink-500/30 bg-pink-500/10 px-1.5 py-0 text-[10px] font-medium text-pink-400">
                IG
              </span>
            )}
            {conversation.channel === "messenger" && (
              <span className="inline-flex items-center rounded border border-blue-500/30 bg-blue-500/10 px-1.5 py-0 text-[10px] font-medium text-blue-400">
                Messenger
              </span>
            )}
            {conversation.whatsapp_config && (
              <span
                className="inline-flex max-w-full items-center gap-1 rounded border border-emerald-500/25 bg-emerald-500/10 px-1.5 py-0 text-[10px] font-medium text-emerald-400 truncate"
                title={
                  conversation.whatsapp_config.display_phone_number ??
                  conversation.whatsapp_config.phone_number_id
                }
              >
                {conversation.whatsapp_config.label}
              </span>
            )}
            <LeadTempBadge
              temperature={conversation.lead_temperature}
              score={conversation.lead_score}
            />
            {sla.status !== "none" && sla.label && (
              <span
                className={cn(
                  "inline-flex items-center gap-0.5 rounded border px-1.5 py-0 text-[10px] font-medium",
                  sla.status === "breached"
                    ? "border-red-500/35 bg-red-500/15 text-red-400"
                    : sla.status === "warning"
                      ? "border-amber-500/35 bg-amber-500/15 text-amber-400"
                      : "border-border bg-muted/60 text-muted-foreground",
                )}
              >
                {sla.status === "breached" ? (
                  <AlertTriangle className="h-2.5 w-2.5" />
                ) : (
                  <Clock className="h-2.5 w-2.5" />
                )}
                {sla.label}
              </span>
            )}
            {conversation.csat_score && (
              <span
                className="inline-flex items-center gap-0.5 rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0 text-[10px] font-medium text-amber-400"
                title={`Customer rating: ${conversation.csat_score}/5`}
              >
                <Star className="h-2.5 w-2.5 fill-amber-400" />
                {conversation.csat_score}/5
              </span>
            )}
          </div>
        )}
        <div className="mt-0.5 flex items-center justify-between gap-2">
          <p className="truncate text-xs text-muted-foreground">
            {conversation.last_message_text || t("noMessagesYet")}
          </p>
          <div className="flex shrink-0 items-center gap-1.5">
            {conversation.unread_count > 0 && (
              <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
                {conversation.unread_count}
              </span>
            )}
            <span
              className={cn(
                "h-2 w-2 rounded-full",
                STATUS_COLORS[conversation.status]
              )}
              title={conversation.status}
            />
          </div>
        </div>
      </div>
    </button>
  );
}
