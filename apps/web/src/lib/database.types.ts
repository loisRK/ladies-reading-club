
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "book_genres": {
                  Row: {
                    "book_id": number,"code": string,"depth": number,"name_en": string,"name_ko": string
                  }
                  ComputedFields: never
                  Insert: {
                    "book_id": number,"code": string,"depth": number,"name_en": string,"name_ko": string
                  }
                  Update: {
                    "book_id"?: number,"code"?: string,"depth"?: number,"name_en"?: string,"name_ko"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "book_genres_book_id_fkey"
      columns: ["book_id"]
isOneToOne: false
      referencedRelation: "books"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "book_genres_book_id_fkey"
      columns: ["book_id"]
isOneToOne: false
      referencedRelation: "member_book_status"
      referencedColumns: ["book_id"]
    }
                  ]
                },"book_keywords": {
                  Row: {
                    "added_by": string | null,"book_id": number,"keyword": string,"source": string,"weight": number
                  }
                  ComputedFields: never
                  Insert: {
                    "added_by"?: string | null,"book_id": number,"keyword": string,"source": string,"weight"?: number
                  }
                  Update: {
                    "added_by"?: string | null,"book_id"?: number,"keyword"?: string,"source"?: string,"weight"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "book_keywords_added_by_fkey"
      columns: ["added_by"]
isOneToOne: false
      referencedRelation: "member_book_status"
      referencedColumns: ["member_id"]
    },{
      foreignKeyName: "book_keywords_added_by_fkey"
      columns: ["added_by"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "book_keywords_book_id_fkey"
      columns: ["book_id"]
isOneToOne: false
      referencedRelation: "books"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "book_keywords_book_id_fkey"
      columns: ["book_id"]
isOneToOne: false
      referencedRelation: "member_book_status"
      referencedColumns: ["book_id"]
    }
                  ]
                },"book_reminders": {
                  Row: {
                    "book_id": number,"kind": Database["public"]['Enums']["push_kind"],"recipient_id": string,"sent_at": string,"stage": number,"state_since": string
                  }
                  ComputedFields: never
                  Insert: {
                    "book_id": number,"kind": Database["public"]['Enums']["push_kind"],"recipient_id": string,"sent_at"?: string,"stage": number,"state_since": string
                  }
                  Update: {
                    "book_id"?: number,"kind"?: Database["public"]['Enums']["push_kind"],"recipient_id"?: string,"sent_at"?: string,"stage"?: number,"state_since"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "book_reminders_book_id_fkey"
      columns: ["book_id"]
isOneToOne: false
      referencedRelation: "books"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "book_reminders_book_id_fkey"
      columns: ["book_id"]
isOneToOne: false
      referencedRelation: "member_book_status"
      referencedColumns: ["book_id"]
    },{
      foreignKeyName: "book_reminders_recipient_id_fkey"
      columns: ["recipient_id"]
isOneToOne: false
      referencedRelation: "member_book_status"
      referencedColumns: ["member_id"]
    },{
      foreignKeyName: "book_reminders_recipient_id_fkey"
      columns: ["recipient_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"books": {
                  Row: {
                    "author": string | null,"cover_url": string | null,"created_at": string,"created_by": string,"description": string | null,"enrich_attempts": number,"enrich_last_error": string | null,"enrich_tried_at": string | null,"enriched_at": string | null,"holder_id": string,"id": number,"isbn": string | null,"kdc_code": string | null,"metadata_raw": Json | null,"metadata_source": string | null,"owner_id": string,"page_count": number | null,"pass_to_id": string | null,"pub_date": string | null,"publisher": string | null,"state_since": string,"status": Database["public"]['Enums']["book_status"],"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author"?: string | null,"cover_url"?: string | null,"created_at"?: string,"created_by": string,"description"?: string | null,"enrich_attempts"?: number,"enrich_last_error"?: string | null,"enrich_tried_at"?: string | null,"enriched_at"?: string | null,"holder_id": string,"id"?: never,"isbn"?: string | null,"kdc_code"?: string | null,"metadata_raw"?: Json | null,"metadata_source"?: string | null,"owner_id": string,"page_count"?: number | null,"pass_to_id"?: string | null,"pub_date"?: string | null,"publisher"?: string | null,"state_since"?: string,"status": Database["public"]['Enums']["book_status"],"title": string,"updated_at"?: string
                  }
                  Update: {
                    "author"?: string | null,"cover_url"?: string | null,"created_at"?: string,"created_by"?: string,"description"?: string | null,"enrich_attempts"?: number,"enrich_last_error"?: string | null,"enrich_tried_at"?: string | null,"enriched_at"?: string | null,"holder_id"?: string,"id"?: never,"isbn"?: string | null,"kdc_code"?: string | null,"metadata_raw"?: Json | null,"metadata_source"?: string | null,"owner_id"?: string,"page_count"?: number | null,"pass_to_id"?: string | null,"pub_date"?: string | null,"publisher"?: string | null,"state_since"?: string,"status"?: Database["public"]['Enums']["book_status"],"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "books_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "member_book_status"
      referencedColumns: ["member_id"]
    },{
      foreignKeyName: "books_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "books_holder_id_fkey"
      columns: ["holder_id"]
isOneToOne: false
      referencedRelation: "member_book_status"
      referencedColumns: ["member_id"]
    },{
      foreignKeyName: "books_holder_id_fkey"
      columns: ["holder_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "books_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "member_book_status"
      referencedColumns: ["member_id"]
    },{
      foreignKeyName: "books_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "books_pass_to_id_fkey"
      columns: ["pass_to_id"]
isOneToOne: false
      referencedRelation: "member_book_status"
      referencedColumns: ["member_id"]
    },{
      foreignKeyName: "books_pass_to_id_fkey"
      columns: ["pass_to_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"events": {
                  Row: {
                    "actor_id": string,"book_id": number | null,"created_at": string,"from_id": string | null,"id": number,"payload": Json | null,"to_id": string | null,"type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id": string,"book_id"?: number | null,"created_at"?: string,"from_id"?: string | null,"id"?: never,"payload"?: Json | null,"to_id"?: string | null,"type": string
                  }
                  Update: {
                    "actor_id"?: string,"book_id"?: number | null,"created_at"?: string,"from_id"?: string | null,"id"?: never,"payload"?: Json | null,"to_id"?: string | null,"type"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "events_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "member_book_status"
      referencedColumns: ["member_id"]
    },{
      foreignKeyName: "events_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "events_book_id_fkey"
      columns: ["book_id"]
isOneToOne: false
      referencedRelation: "books"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "events_book_id_fkey"
      columns: ["book_id"]
isOneToOne: false
      referencedRelation: "member_book_status"
      referencedColumns: ["book_id"]
    }
                  ]
                },"kdc_classes": {
                  Row: {
                    "code": string,"name_en": string,"name_ko": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"name_en": string,"name_ko": string
                  }
                  Update: {
                    "code"?: string,"name_en"?: string,"name_ko"?: string
                  }
                  Relationships: [
                    
                  ]
                },"member_shipping": {
                  Row: {
                    "address": string,"address_detail": string | null,"member_id": string,"phone": string,"recipient_name": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "address": string,"address_detail"?: string | null,"member_id": string,"phone": string,"recipient_name": string,"updated_at"?: string
                  }
                  Update: {
                    "address"?: string,"address_detail"?: string | null,"member_id"?: string,"phone"?: string,"recipient_name"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "member_shipping_member_id_fkey"
      columns: ["member_id"]
isOneToOne: true
      referencedRelation: "member_book_status"
      referencedColumns: ["member_id"]
    },{
      foreignKeyName: "member_shipping_member_id_fkey"
      columns: ["member_id"]
isOneToOne: true
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"members": {
                  Row: {
                    "created_at": string,"display_name": string,"id": string,"installed_at": string | null,"locale": string,"onboarded_at": string | null,"push_tested_at": string | null,"role": Database["public"]['Enums']["member_role"],"status": Database["public"]['Enums']["member_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"display_name": string,"id": string,"installed_at"?: string | null,"locale"?: string,"onboarded_at"?: string | null,"push_tested_at"?: string | null,"role"?: Database["public"]['Enums']["member_role"],"status"?: Database["public"]['Enums']["member_status"]
                  }
                  Update: {
                    "created_at"?: string,"display_name"?: string,"id"?: string,"installed_at"?: string | null,"locale"?: string,"onboarded_at"?: string | null,"push_tested_at"?: string | null,"role"?: Database["public"]['Enums']["member_role"],"status"?: Database["public"]['Enums']["member_status"]
                  }
                  Relationships: [
                    
                  ]
                },"push_outbox": {
                  Row: {
                    "attempts": number,"claimed_at": string | null,"created_at": string,"id": number,"kind": Database["public"]['Enums']["push_kind"],"last_error": string | null,"params": NonNullable<Json>,"recipient_id": string,"send_after": string,"sent_at": string | null,"status": Database["public"]['Enums']["outbox_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"claimed_at"?: string | null,"created_at"?: string,"id"?: never,"kind": Database["public"]['Enums']["push_kind"],"last_error"?: string | null,"params"?: NonNullable<Json>,"recipient_id": string,"send_after"?: string,"sent_at"?: string | null,"status"?: Database["public"]['Enums']["outbox_status"]
                  }
                  Update: {
                    "attempts"?: number,"claimed_at"?: string | null,"created_at"?: string,"id"?: never,"kind"?: Database["public"]['Enums']["push_kind"],"last_error"?: string | null,"params"?: NonNullable<Json>,"recipient_id"?: string,"send_after"?: string,"sent_at"?: string | null,"status"?: Database["public"]['Enums']["outbox_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "push_outbox_recipient_id_fkey"
      columns: ["recipient_id"]
isOneToOne: false
      referencedRelation: "member_book_status"
      referencedColumns: ["member_id"]
    },{
      foreignKeyName: "push_outbox_recipient_id_fkey"
      columns: ["recipient_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"push_subscriptions": {
                  Row: {
                    "auth": string,"created_at": string,"endpoint": string,"id": number,"last_ok_at": string | null,"member_id": string,"p256dh": string,"user_agent": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "auth": string,"created_at"?: string,"endpoint": string,"id"?: never,"last_ok_at"?: string | null,"member_id": string,"p256dh": string,"user_agent"?: string | null
                  }
                  Update: {
                    "auth"?: string,"created_at"?: string,"endpoint"?: string,"id"?: never,"last_ok_at"?: string | null,"member_id"?: string,"p256dh"?: string,"user_agent"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "push_subscriptions_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "member_book_status"
      referencedColumns: ["member_id"]
    },{
      foreignKeyName: "push_subscriptions_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"reads": {
                  Row: {
                    "book_id": number,"finished_at": string,"finished_at_edited": boolean,"member_id": string,"via": Database["public"]['Enums']["read_via"]
                  }
                  ComputedFields: never
                  Insert: {
                    "book_id": number,"finished_at"?: string,"finished_at_edited"?: boolean,"member_id": string,"via": Database["public"]['Enums']["read_via"]
                  }
                  Update: {
                    "book_id"?: number,"finished_at"?: string,"finished_at_edited"?: boolean,"member_id"?: string,"via"?: Database["public"]['Enums']["read_via"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "reads_book_id_fkey"
      columns: ["book_id"]
isOneToOne: false
      referencedRelation: "books"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reads_book_id_fkey"
      columns: ["book_id"]
isOneToOne: false
      referencedRelation: "member_book_status"
      referencedColumns: ["book_id"]
    },{
      foreignKeyName: "reads_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "member_book_status"
      referencedColumns: ["member_id"]
    },{
      foreignKeyName: "reads_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                },"requests": {
                  Row: {
                    "book_id": number,"member_id": string,"priority": number,"requested_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "book_id": number,"member_id": string,"priority"?: number,"requested_at"?: string
                  }
                  Update: {
                    "book_id"?: number,"member_id"?: string,"priority"?: number,"requested_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "requests_book_id_fkey"
      columns: ["book_id"]
isOneToOne: false
      referencedRelation: "books"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "requests_book_id_fkey"
      columns: ["book_id"]
isOneToOne: false
      referencedRelation: "member_book_status"
      referencedColumns: ["book_id"]
    },{
      foreignKeyName: "requests_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "member_book_status"
      referencedColumns: ["member_id"]
    },{
      foreignKeyName: "requests_member_id_fkey"
      columns: ["member_id"]
isOneToOne: false
      referencedRelation: "members"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            "member_book_status": {
                  Row: {
                    "book_id": number,"finished_at": string | null,"is_owner": boolean | null,"is_read": boolean | null,"member_id": string,"queue_position": number | null,"relation": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                }
          }
          Functions: {
            "_dispatch_enrich":
{ Args: { "p_book_id": number }; Returns: undefined
                           },
"_dispatch_outbox":
{ Args: { "p_id": number }; Returns: undefined
                           },
"_enqueue_push":
{ Args: { "p_kind": Database["public"]['Enums']["push_kind"],"p_params": Json,"p_recipient": string }; Returns: number
                           },
"_finished_at":
{ Args: { "p_on": string }; Returns: string
                           },
"_lock_book":
{ Args: { "p_book_id": number }; Returns: {
              "author": string | null,
"cover_url": string | null,
"created_at": string,
"created_by": string,
"description": string | null,
"enrich_attempts": number,
"enrich_last_error": string | null,
"enrich_tried_at": string | null,
"enriched_at": string | null,
"holder_id": string,
"id": number,
"isbn": string | null,
"kdc_code": string | null,
"metadata_raw": Json | null,
"metadata_source": string | null,
"owner_id": string,
"page_count": number | null,
"pass_to_id": string | null,
"pub_date": string | null,
"publisher": string | null,
"state_since": string,
"status": Database["public"]['Enums']["book_status"],
"title": string,
"updated_at": string
            }
                          SetofOptions: {
        from: "*"
        to: "books"
        isOneToOne: true
        isSetofReturn: false
      } },
"_log_event":
{ Args: { "p_book_id": number,"p_from_id": string,"p_payload": Json,"p_to_id": string,"p_type": string }; Returns: undefined
                           },
"_next_receiver":
{ Args: { "p_book_id": number,"p_exclude": (string)[] }; Returns: string
                           },
"_payload":
{ Args: { "p_book": Omit<Database["public"]['Tables']["books"]['Row'], Database["public"]['Tables']["books"]['ComputedFields']>,"p_removed"?: Json }; Returns: Json
                           },
"_require_active":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"_trim_ws":
{ Args: { "p": string }; Returns: string
                           },
"admin_member_overview":
{ Args: Record<PropertyKey, never>; Returns: {
              "created_at": string,"display_name": string,"has_push": boolean,"id": string,"installed_at": string,"onboarded_at": string,"push_tested_at": string,"status": Database["public"]['Enums']["member_status"]
            }[]
                           },
"approve_member":
{ Args: { "p_member_id": string }; Returns: undefined
                           },
"archive_book":
{ Args: { "p_book_id": number }; Returns: undefined
                           },
"cancel_request":
{ Args: { "p_book_id": number }; Returns: undefined
                           },
"claim_book_enrichment":
{ Args: { "p_book_id": number }; Returns: string
                           },
"claim_outbox":
{ Args: { "p_id": number }; Returns: {
              "attempts": number,
"claimed_at": string | null,
"created_at": string,
"id": number,
"kind": Database["public"]['Enums']["push_kind"],
"last_error": string | null,
"params": NonNullable<Json>,
"recipient_id": string,
"send_after": string,
"sent_at": string | null,
"status": Database["public"]['Enums']["outbox_status"]
            }[]
                          SetofOptions: {
        from: "*"
        to: "push_outbox"
        isOneToOne: false
        isSetofReturn: true
      } },
"clear_shipping":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"fail_book_enrichment":
{ Args: { "p_book_id": number,"p_error": string }; Returns: undefined
                           },
"fill_book_info":
{ Args: { "p_book_id": number,"p_cover_url": string,"p_isbn": string,"p_publisher": string }; Returns: undefined
                           },
"finish_onboarding":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"finish_outbox":
{ Args: { "p_error"?: string,"p_id": number,"p_status": Database["public"]['Enums']["outbox_status"] }; Returns: undefined
                           },
"finish_reading":
{ Args: { "p_book_id": number,"p_finished_on"?: string }; Returns: undefined
                           },
"incoming_count":
{ Args: { "p_member": string }; Returns: number
                           },
"is_active_member":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"mark_read_separately":
{ Args: { "p_book_id": number,"p_finished_on"?: string }; Returns: undefined
                           },
"mark_received":
{ Args: { "p_book_ids": (number)[] }; Returns: undefined
                           },
"mark_sent":
{ Args: { "p_book_ids": (number)[],"p_to": string }; Returns: undefined
                           },
"read_started_at":
{ Args: { "p_book_id": number,"p_member_id": string }; Returns: string
                           },
"reclaim_book":
{ Args: { "p_book_id": number }; Returns: undefined
                           },
"register_book":
{ Args: { "p_author": string,"p_cover_url": string,"p_holder_done"?: boolean,"p_holder_id"?: string,"p_isbn": string,"p_mode": Database["public"]['Enums']["register_mode"],"p_owner_id": string,"p_publisher": string,"p_title": string }; Returns: number
                           },
"request_book":
{ Args: { "p_book_id": number }; Returns: undefined
                           },
"retry_book_enrichment":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"retry_outbox":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"save_book_enrichment":
{ Args: { "p_book_id": number,"p_kdc": string,"p_keywords": Json,"p_page_count": number,"p_raw": Json,"p_source": string }; Returns: undefined
                           },
"save_push_subscription":
{ Args: { "p_auth": string,"p_endpoint": string,"p_p256dh": string,"p_user_agent": string }; Returns: number
                           },
"save_shipping":
{ Args: { "p_address": string,"p_address_detail": string,"p_phone": string,"p_recipient_name": string }; Returns: undefined
                           },
"send_reminders":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"set_book_holder":
{ Args: { "p_book_id": number,"p_holder_done": boolean,"p_holder_id": string }; Returns: undefined
                           },
"update_book_info":
{ Args: { "p_author": string,"p_book_id": number,"p_cover_url": string,"p_publisher": string,"p_title": string }; Returns: undefined
                           },
"update_finished_at":
{ Args: { "p_book_id": number,"p_finished_on": string }; Returns: undefined
                           }
          }
          Enums: {
            "book_status": "READING"|"READY_TO_PASS"|"IN_TRANSIT"|"HOLDING"|"RETURNING"|"AT_HOME"|"ARCHIVED","member_role": "member"|"admin","member_status": "pending"|"active"|"removed","outbox_status": "pending"|"sent"|"failed"|"skipped","push_kind": "member_waiting"|"member_approved"|"book_coming"|"book_requested"|"book_received"|"book_receiver_changed"|"book_request_canceled"|"book_reclaim"|"book_registered"|"book_sent"|"book_sent_many"|"remind_send"|"remind_return"|"remind_reading"|"remind_receive","read_via": "CIRCULATION"|"SEPARATE","register_mode": "READ_NOW"|"ALREADY_READ"|"LEND_FIRST"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "book_status": ["READING", "READY_TO_PASS", "IN_TRANSIT", "HOLDING", "RETURNING", "AT_HOME", "ARCHIVED"],"member_role": ["member", "admin"],"member_status": ["pending", "active", "removed"],"outbox_status": ["pending", "sent", "failed", "skipped"],"push_kind": ["member_waiting", "member_approved", "book_coming", "book_requested", "book_received", "book_receiver_changed", "book_request_canceled", "book_reclaim", "book_registered", "book_sent", "book_sent_many", "remind_send", "remind_return", "remind_reading", "remind_receive"],"read_via": ["CIRCULATION", "SEPARATE"],"register_mode": ["READ_NOW", "ALREADY_READ", "LEND_FIRST"]
          }
        }
} as const
