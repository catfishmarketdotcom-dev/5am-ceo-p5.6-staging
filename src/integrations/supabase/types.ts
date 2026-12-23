export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      agent_events: {
        Row: {
          business_id: string
          created_at: string
          from_agent: string
          from_execution_id: string
          id: string
          kind: string
          organization_id: string
          payload: NonNullable<Json>
          to_agent: string
          to_execution_id: string | null
        }
        ComputedFields: never
        Insert: {
          business_id: string
          created_at?: string
          from_agent: string
          from_execution_id: string
          id?: string
          kind: string
          organization_id: string
          payload?: NonNullable<Json>
          to_agent: string
          to_execution_id?: string | null
        }
        Update: {
          business_id?: string
          created_at?: string
          from_agent?: string
          from_execution_id?: string
          id?: string
          kind?: string
          organization_id?: string
          payload?: NonNullable<Json>
          to_agent?: string
          to_execution_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "agent_events_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "org_businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_events_from_agent_fkey"
            columns: ["from_agent"]
            isOneToOne: false
            referencedRelation: "agent_registry"
            referencedColumns: ["agent_key"]
          },
          {
            foreignKeyName: "agent_events_from_execution_id_fkey"
            columns: ["from_execution_id"]
            isOneToOne: false
            referencedRelation: "agent_executions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_events_to_agent_fkey"
            columns: ["to_agent"]
            isOneToOne: false
            referencedRelation: "agent_registry"
            referencedColumns: ["agent_key"]
          },
          {
            foreignKeyName: "agent_events_to_execution_id_fkey"
            columns: ["to_execution_id"]
            isOneToOne: false
            referencedRelation: "agent_executions"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_execution_attempts: {
        Row: {
          actor_id: string | null
          agent_key: string
          attempted_at: string
          business_id: string
          execution_token: string | null
          id: string
          organization_id: string | null
          outcome: string
          reason: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          agent_key: string
          attempted_at?: string
          business_id: string
          execution_token?: string | null
          id?: string
          organization_id?: string | null
          outcome: string
          reason?: string | null
          user_id: string
        }
        Update: {
          actor_id?: string | null
          agent_key?: string
          attempted_at?: string
          business_id?: string
          execution_token?: string | null
          id?: string
          organization_id?: string | null
          outcome?: string
          reason?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_execution_attempts_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_execution_attempts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_execution_limits: {
        Row: {
          agent_key: string
          business_id: string
          execution_token: string | null
          id: string
          last_started_at: string | null
          next_allowed_at: string | null
          organization_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          agent_key: string
          business_id: string
          execution_token?: string | null
          id?: string
          last_started_at?: string | null
          next_allowed_at?: string | null
          organization_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          agent_key?: string
          business_id?: string
          execution_token?: string | null
          id?: string
          last_started_at?: string | null
          next_allowed_at?: string | null
          organization_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_execution_limits_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_execution_policies: {
        Row: {
          agent_key: string
          cooldown_seconds: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agent_key: string
          cooldown_seconds?: number
          updated_at?: string
        }
        Update: {
          agent_key?: string
          cooldown_seconds?: number
          updated_at?: string
        }
        Relationships: []
      }
      agent_executions: {
        Row: {
          agent_key: string
          brief_id: string | null
          business_id: string
          chain: string[]
          completed_at: string | null
          depth: number
          duration_ms: number | null
          error_code: string | null
          estimated_cost: number
          id: string
          idempotency_key: string | null
          input_summary: string | null
          organization_id: string
          output_summary: string | null
          parent_execution_id: string | null
          provider_usage: NonNullable<Json>
          retry_of: string | null
          started_at: string
          status: string
          trigger_type: string
          triggered_by: string | null
        }
        ComputedFields: never
        Insert: {
          agent_key: string
          brief_id?: string | null
          business_id: string
          chain?: string[]
          completed_at?: string | null
          depth?: number
          duration_ms?: number | null
          error_code?: string | null
          estimated_cost?: number
          id?: string
          idempotency_key?: string | null
          input_summary?: string | null
          organization_id: string
          output_summary?: string | null
          parent_execution_id?: string | null
          provider_usage?: NonNullable<Json>
          retry_of?: string | null
          started_at?: string
          status?: string
          trigger_type: string
          triggered_by?: string | null
        }
        Update: {
          agent_key?: string
          brief_id?: string | null
          business_id?: string
          chain?: string[]
          completed_at?: string | null
          depth?: number
          duration_ms?: number | null
          error_code?: string | null
          estimated_cost?: number
          id?: string
          idempotency_key?: string | null
          input_summary?: string | null
          organization_id?: string
          output_summary?: string | null
          parent_execution_id?: string | null
          provider_usage?: NonNullable<Json>
          retry_of?: string | null
          started_at?: string
          status?: string
          trigger_type?: string
          triggered_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "agent_executions_agent_key_fkey"
            columns: ["agent_key"]
            isOneToOne: false
            referencedRelation: "agent_registry"
            referencedColumns: ["agent_key"]
          },
          {
            foreignKeyName: "agent_executions_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "org_businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_executions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_executions_parent_execution_id_fkey"
            columns: ["parent_execution_id"]
            isOneToOne: false
            referencedRelation: "agent_executions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_executions_retry_of_fkey"
            columns: ["retry_of"]
            isOneToOne: false
            referencedRelation: "agent_executions"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_integration_events: {
        Row: {
          business_id: string
          created_at: string
          event_type: string
          execution_id: string
          id: string
          organization_id: string
          payload: NonNullable<Json>
          status: string
        }
        ComputedFields: never
        Insert: {
          business_id: string
          created_at?: string
          event_type: string
          execution_id: string
          id?: string
          organization_id: string
          payload?: NonNullable<Json>
          status?: string
        }
        Update: {
          business_id?: string
          created_at?: string
          event_type?: string
          execution_id?: string
          id?: string
          organization_id?: string
          payload?: NonNullable<Json>
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_integration_events_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "org_businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_integration_events_execution_id_fkey"
            columns: ["execution_id"]
            isOneToOne: false
            referencedRelation: "agent_executions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_integration_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_logs: {
        Row: {
          action: string
          agent: string
          brief_id: string | null
          created_at: string
          detail: string | null
          id: string
          organization_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          agent: string
          brief_id?: string | null
          created_at?: string
          detail?: string | null
          id?: string
          organization_id?: string | null
          user_id: string
        }
        Update: {
          action?: string
          agent?: string
          brief_id?: string | null
          created_at?: string
          detail?: string | null
          id?: string
          organization_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_logs_brief_id_fkey"
            columns: ["brief_id"]
            isOneToOne: false
            referencedRelation: "briefs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agent_logs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      agent_registry: {
        Row: {
          agent_key: string
          agent_name: string
          description: string
          enabled: boolean
          input_schema: string
          output_schema: string
          required_permissions: string[]
          role: string
          role_id: string
          runtime_type: string
          supported_triggers: string[]
          version: number
        }
        ComputedFields: never
        Insert: {
          agent_key: string
          agent_name: string
          description: string
          enabled?: boolean
          input_schema: string
          output_schema: string
          required_permissions?: string[]
          role: string
          role_id: string
          runtime_type: string
          supported_triggers?: string[]
          version?: number
        }
        Update: {
          agent_key?: string
          agent_name?: string
          description?: string
          enabled?: boolean
          input_schema?: string
          output_schema?: string
          required_permissions?: string[]
          role?: string
          role_id?: string
          runtime_type?: string
          supported_triggers?: string[]
          version?: number
        }
        Relationships: []
      }
      agent_settings: {
        Row: {
          agent: string
          created_at: string
          custom_prompt: string | null
          enabled: boolean
          id: string
          organization_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          agent: string
          created_at?: string
          custom_prompt?: string | null
          enabled?: boolean
          id?: string
          organization_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          agent?: string
          created_at?: string
          custom_prompt?: string | null
          enabled?: boolean
          id?: string
          organization_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agent_settings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      automation_alerts: {
        Row: {
          acknowledged_at: string | null
          acknowledged_by: string | null
          created_at: string
          delivery_id: string | null
          id: string
          kind: string
          message: string
          organization_id: string | null
          workflow_id: string | null
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          created_at?: string
          delivery_id?: string | null
          id?: string
          kind: string
          message: string
          organization_id?: string | null
          workflow_id?: string | null
        }
        Update: {
          acknowledged_at?: string | null
          acknowledged_by?: string | null
          created_at?: string
          delivery_id?: string | null
          id?: string
          kind?: string
          message?: string
          organization_id?: string | null
          workflow_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "automation_alerts_delivery_id_fkey"
            columns: ["delivery_id"]
            isOneToOne: false
            referencedRelation: "automation_deliveries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "automation_alerts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "automation_alerts_workflow_id_fkey"
            columns: ["workflow_id"]
            isOneToOne: false
            referencedRelation: "automation_platform_workflow_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "automation_alerts_workflow_id_fkey"
            columns: ["workflow_id"]
            isOneToOne: false
            referencedRelation: "automation_workflows"
            referencedColumns: ["id"]
          },
        ]
      }
      automation_cleanup_log: {
        Row: {
          deleted: NonNullable<Json>
          id: string
          protected: NonNullable<Json>
          ran_at: string
        }
        ComputedFields: never
        Insert: {
          deleted?: NonNullable<Json>
          id?: string
          protected?: NonNullable<Json>
          ran_at?: string
        }
        Update: {
          deleted?: NonNullable<Json>
          id?: string
          protected?: NonNullable<Json>
          ran_at?: string
        }
        Relationships: []
      }
      automation_control: {
        Row: {
          dispatch_mode: string
          id: boolean
          updated_at: string
          updated_reason: string | null
        }
        ComputedFields: never
        Insert: {
          dispatch_mode?: string
          id?: boolean
          updated_at?: string
          updated_reason?: string | null
        }
        Update: {
          dispatch_mode?: string
          id?: boolean
          updated_at?: string
          updated_reason?: string | null
        }
        Relationships: []
      }
      automation_cutover_snapshot_rows: {
        Row: {
          row_data: NonNullable<Json>
          row_sha256: string
          snapshot_id: string
          source_id: string
          source_table: string
        }
        ComputedFields: never
        Insert: {
          row_data: NonNullable<Json>
          row_sha256: string
          snapshot_id: string
          source_id: string
          source_table: string
        }
        Update: {
          row_data?: NonNullable<Json>
          row_sha256?: string
          snapshot_id?: string
          source_id?: string
          source_table?: string
        }
        Relationships: [
          {
            foreignKeyName: "automation_cutover_snapshot_rows_snapshot_id_fkey"
            columns: ["snapshot_id"]
            isOneToOne: false
            referencedRelation: "automation_cutover_snapshots"
            referencedColumns: ["id"]
          },
        ]
      }
      automation_cutover_snapshots: {
        Row: {
          created_at: string
          id: string
          label: string
          table_counts: NonNullable<Json>
          table_fingerprints: NonNullable<Json>
          verification: Json | null
          verified_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          label: string
          table_counts?: NonNullable<Json>
          table_fingerprints?: NonNullable<Json>
          verification?: Json | null
          verified_at?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          label?: string
          table_counts?: NonNullable<Json>
          table_fingerprints?: NonNullable<Json>
          verification?: Json | null
          verified_at?: string | null
        }
        Relationships: []
      }
      automation_deliveries: {
        Row: {
          attempt_count: number
          business_id: string
          completed_at: string | null
          created_at: string
          delivery_generation: string
          event_id: string
          held: boolean
          hold_reason: string | null
          id: string
          is_test: boolean
          last_error: string | null
          last_status_code: number | null
          lease_token: string | null
          legacy_id: string | null
          locked_until: string | null
          max_attempts: number
          next_attempt_at: string
          organization_id: string
          provider: string
          provider_reference: string | null
          replay_token: string | null
          resolution_note: string | null
          resolved_at: string | null
          resolved_by: string | null
          result: Json | null
          started_at: string | null
          status: string
          workflow_id: string
        }
        ComputedFields: never
        Insert: {
          attempt_count?: number
          business_id: string
          completed_at?: string | null
          created_at?: string
          delivery_generation?: string
          event_id: string
          held?: boolean
          hold_reason?: string | null
          id?: string
          is_test?: boolean
          last_error?: string | null
          last_status_code?: number | null
          lease_token?: string | null
          legacy_id?: string | null
          locked_until?: string | null
          max_attempts?: number
          next_attempt_at?: string
          organization_id: string
          provider: string
          provider_reference?: string | null
          replay_token?: string | null
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          result?: Json | null
          started_at?: string | null
          status?: string
          workflow_id: string
        }
        Update: {
          attempt_count?: number
          business_id?: string
          completed_at?: string | null
          created_at?: string
          delivery_generation?: string
          event_id?: string
          held?: boolean
          hold_reason?: string | null
          id?: string
          is_test?: boolean
          last_error?: string | null
          last_status_code?: number | null
          lease_token?: string | null
          legacy_id?: string | null
          locked_until?: string | null
          max_attempts?: number
          next_attempt_at?: string
          organization_id?: string
          provider?: string
          provider_reference?: string | null
          replay_token?: string | null
          resolution_note?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          result?: Json | null
          started_at?: string | null
          status?: string
          workflow_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "automation_deliveries_business_id_organization_id_fkey"
            columns: ["business_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "org_businesses"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "automation_deliveries_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "automation_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "automation_deliveries_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "automation_deliveries_workflow_id_fkey"
            columns: ["workflow_id"]
            isOneToOne: false
            referencedRelation: "automation_platform_workflow_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "automation_deliveries_workflow_id_fkey"
            columns: ["workflow_id"]
            isOneToOne: false
            referencedRelation: "automation_workflows"
            referencedColumns: ["id"]
          },
        ]
      }
      automation_delivery_attempts: {
        Row: {
          attempt_number: number
          attempted_at: string
          delivery_id: string
          destination: string | null
          duration_ms: number | null
          event_id: string
          failure_category: string | null
          http_status: number | null
          id: string
          initiated_by: string | null
          organization_id: string
          outcome: string
          provider: string
          response_summary: string | null
          retry_decision: string
          signing_key_id: string | null
          source: string
        }
        ComputedFields: never
        Insert: {
          attempt_number: number
          attempted_at?: string
          delivery_id: string
          destination?: string | null
          duration_ms?: number | null
          event_id: string
          failure_category?: string | null
          http_status?: number | null
          id?: string
          initiated_by?: string | null
          organization_id: string
          outcome: string
          provider: string
          response_summary?: string | null
          retry_decision: string
          signing_key_id?: string | null
          source?: string
        }
        Update: {
          attempt_number?: number
          attempted_at?: string
          delivery_id?: string
          destination?: string | null
          duration_ms?: number | null
          event_id?: string
          failure_category?: string | null
          http_status?: number | null
          id?: string
          initiated_by?: string | null
          organization_id?: string
          outcome?: string
          provider?: string
          response_summary?: string | null
          retry_decision?: string
          signing_key_id?: string | null
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "automation_delivery_attempts_delivery_id_fkey"
            columns: ["delivery_id"]
            isOneToOne: false
            referencedRelation: "automation_deliveries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "automation_delivery_attempts_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "automation_events"
            referencedColumns: ["id"]
          },
        ]
      }
      automation_events: {
        Row: {
          business_id: string
          created_at: string
          event_type: string
          execution_id: string | null
          id: string
          idempotency_key: string
          initiating_user_id: string | null
          legacy_id: string | null
          legacy_table: string | null
          organization_id: string
          payload: NonNullable<Json>
          record_id: string | null
          record_type: string | null
          routed_at: string | null
          source: string
        }
        ComputedFields: never
        Insert: {
          business_id: string
          created_at?: string
          event_type: string
          execution_id?: string | null
          id?: string
          idempotency_key: string
          initiating_user_id?: string | null
          legacy_id?: string | null
          legacy_table?: string | null
          organization_id: string
          payload?: NonNullable<Json>
          record_id?: string | null
          record_type?: string | null
          routed_at?: string | null
          source: string
        }
        Update: {
          business_id?: string
          created_at?: string
          event_type?: string
          execution_id?: string | null
          id?: string
          idempotency_key?: string
          initiating_user_id?: string | null
          legacy_id?: string | null
          legacy_table?: string | null
          organization_id?: string
          payload?: NonNullable<Json>
          record_id?: string | null
          record_type?: string | null
          routed_at?: string | null
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "automation_events_business_id_organization_id_fkey"
            columns: ["business_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "org_businesses"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "automation_events_execution_id_fkey"
            columns: ["execution_id"]
            isOneToOne: false
            referencedRelation: "agent_executions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "automation_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      automation_idempotency_keys: {
        Row: {
          action: string
          business_id: string | null
          completed_at: string | null
          created_at: string
          credential_id: string
          expires_at: string
          id: string
          idem_key: string
          organization_id: string
          request_fingerprint: string
          resource_id: string | null
          resource_type: string | null
          response_body: Json | null
          response_status: number | null
          status: string
        }
        ComputedFields: never
        Insert: {
          action: string
          business_id?: string | null
          completed_at?: string | null
          created_at?: string
          credential_id: string
          expires_at?: string
          id?: string
          idem_key: string
          organization_id: string
          request_fingerprint: string
          resource_id?: string | null
          resource_type?: string | null
          response_body?: Json | null
          response_status?: number | null
          status?: string
        }
        Update: {
          action?: string
          business_id?: string | null
          completed_at?: string | null
          created_at?: string
          credential_id?: string
          expires_at?: string
          id?: string
          idem_key?: string
          organization_id?: string
          request_fingerprint?: string
          resource_id?: string | null
          resource_type?: string | null
          response_body?: Json | null
          response_status?: number | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "automation_idempotency_keys_credential_id_fkey"
            columns: ["credential_id"]
            isOneToOne: false
            referencedRelation: "n8n_service_credentials"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "automation_idempotency_keys_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      automation_recovery_audit: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          delivery_id: string
          id: string
          note: string | null
          organization_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          delivery_id: string
          id?: string
          note?: string | null
          organization_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          delivery_id?: string
          id?: string
          note?: string | null
          organization_id?: string | null
        }
        Relationships: []
      }
      automation_retention_policy: {
        Row: {
          record_kind: string
          retain_days: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          record_kind: string
          retain_days: number
          updated_at?: string
        }
        Update: {
          record_kind?: string
          retain_days?: number
          updated_at?: string
        }
        Relationships: []
      }
      automation_workflow_opt_ins: {
        Row: {
          business_id: string
          organization_id: string
          workflow_id: string
        }
        ComputedFields: never
        Insert: {
          business_id: string
          organization_id: string
          workflow_id: string
        }
        Update: {
          business_id?: string
          organization_id?: string
          workflow_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "automation_workflow_opt_ins_business_id_organization_id_fkey"
            columns: ["business_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "org_businesses"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "automation_workflow_opt_ins_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "automation_workflow_opt_ins_workflow_id_fkey"
            columns: ["workflow_id"]
            isOneToOne: false
            referencedRelation: "automation_platform_workflow_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "automation_workflow_opt_ins_workflow_id_fkey"
            columns: ["workflow_id"]
            isOneToOne: false
            referencedRelation: "automation_workflows"
            referencedColumns: ["id"]
          },
        ]
      }
      automation_workflow_run_steps: {
        Row: {
          created_at: string
          duration_ms: number | null
          error: string | null
          id: string
          input_summary: string | null
          organization_id: string
          outcome: string
          resource_ref: string | null
          run_id: string
          step_index: number
          step_kind: string
          step_type: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          duration_ms?: number | null
          error?: string | null
          id?: string
          input_summary?: string | null
          organization_id: string
          outcome: string
          resource_ref?: string | null
          run_id: string
          step_index: number
          step_kind: string
          step_type: string
        }
        Update: {
          created_at?: string
          duration_ms?: number | null
          error?: string | null
          id?: string
          input_summary?: string | null
          organization_id?: string
          outcome?: string
          resource_ref?: string | null
          run_id?: string
          step_index?: number
          step_kind?: string
          step_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "automation_workflow_run_steps_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "automation_workflow_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      automation_workflow_runs: {
        Row: {
          business_id: string
          completed_at: string | null
          error: string | null
          event_id: string
          id: string
          organization_id: string
          skip_reason: string | null
          started_at: string
          status: string
          workflow_id: string
          workflow_version: number
        }
        ComputedFields: never
        Insert: {
          business_id: string
          completed_at?: string | null
          error?: string | null
          event_id: string
          id?: string
          organization_id: string
          skip_reason?: string | null
          started_at?: string
          status?: string
          workflow_id: string
          workflow_version: number
        }
        Update: {
          business_id?: string
          completed_at?: string | null
          error?: string | null
          event_id?: string
          id?: string
          organization_id?: string
          skip_reason?: string | null
          started_at?: string
          status?: string
          workflow_id?: string
          workflow_version?: number
        }
        Relationships: [
          {
            foreignKeyName: "automation_workflow_runs_business_id_organization_id_fkey"
            columns: ["business_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "org_businesses"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "automation_workflow_runs_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "automation_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "automation_workflow_runs_workflow_id_fkey"
            columns: ["workflow_id"]
            isOneToOne: false
            referencedRelation: "automation_platform_workflow_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "automation_workflow_runs_workflow_id_fkey"
            columns: ["workflow_id"]
            isOneToOne: false
            referencedRelation: "automation_workflows"
            referencedColumns: ["id"]
          },
        ]
      }
      automation_workflow_versions: {
        Row: {
          change_note: string | null
          changed_by: string | null
          created_at: string
          definition: NonNullable<Json>
          id: string
          version: number
          workflow_id: string
        }
        ComputedFields: never
        Insert: {
          change_note?: string | null
          changed_by?: string | null
          created_at?: string
          definition: NonNullable<Json>
          id?: string
          version: number
          workflow_id: string
        }
        Update: {
          change_note?: string | null
          changed_by?: string | null
          created_at?: string
          definition?: NonNullable<Json>
          id?: string
          version?: number
          workflow_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "automation_workflow_versions_workflow_id_fkey"
            columns: ["workflow_id"]
            isOneToOne: false
            referencedRelation: "automation_platform_workflow_directory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "automation_workflow_versions_workflow_id_fkey"
            columns: ["workflow_id"]
            isOneToOne: false
            referencedRelation: "automation_workflows"
            referencedColumns: ["id"]
          },
        ]
      }
      automation_workflows: {
        Row: {
          actions: NonNullable<Json>
          business_id: string | null
          conditions: NonNullable<Json>
          created_at: string
          created_by: string | null
          description: string | null
          enabled: boolean
          id: string
          legacy_workflow_key: string | null
          name: string
          organization_id: string | null
          owner_kind: string
          provider: string
          provider_config: NonNullable<Json>
          trigger_event: string
          updated_at: string
          updated_by: string | null
          version: number
          workflow_key: string
        }
        ComputedFields: never
        Insert: {
          actions?: NonNullable<Json>
          business_id?: string | null
          conditions?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          description?: string | null
          enabled?: boolean
          id?: string
          legacy_workflow_key?: string | null
          name: string
          organization_id?: string | null
          owner_kind: string
          provider?: string
          provider_config?: NonNullable<Json>
          trigger_event: string
          updated_at?: string
          updated_by?: string | null
          version?: number
          workflow_key: string
        }
        Update: {
          actions?: NonNullable<Json>
          business_id?: string | null
          conditions?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          description?: string | null
          enabled?: boolean
          id?: string
          legacy_workflow_key?: string | null
          name?: string
          organization_id?: string | null
          owner_kind?: string
          provider?: string
          provider_config?: NonNullable<Json>
          trigger_event?: string
          updated_at?: string
          updated_by?: string | null
          version?: number
          workflow_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "automation_workflows_business_id_organization_id_fkey"
            columns: ["business_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "org_businesses"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "automation_workflows_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      brief_execution_claims: {
        Row: {
          business_date: string
          business_id: string
          lease_until: string | null
          organization_id: string | null
          state: string
          token: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          business_date: string
          business_id: string
          lease_until?: string | null
          organization_id?: string | null
          state?: string
          token?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          business_date?: string
          business_id?: string
          lease_until?: string | null
          organization_id?: string | null
          state?: string
          token?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "brief_execution_claims_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "brief_execution_claims_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      briefs: {
        Row: {
          biggest_risk: string | null
          brief_date: string
          business_id: string | null
          created_at: string
          generation_revision: number
          id: string
          organization_id: string | null
          revenue_snapshot: NonNullable<Json>
          status: string
          summary: string | null
          todays_three: NonNullable<Json>
          top_opportunity: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          biggest_risk?: string | null
          brief_date?: string
          business_id?: string | null
          created_at?: string
          generation_revision?: number
          id?: string
          organization_id?: string | null
          revenue_snapshot?: NonNullable<Json>
          status?: string
          summary?: string | null
          todays_three?: NonNullable<Json>
          top_opportunity?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          biggest_risk?: string | null
          brief_date?: string
          business_id?: string | null
          created_at?: string
          generation_revision?: number
          id?: string
          organization_id?: string | null
          revenue_snapshot?: NonNullable<Json>
          status?: string
          summary?: string | null
          todays_three?: NonNullable<Json>
          top_opportunity?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "briefs_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "briefs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      businesses: {
        Row: {
          channels: string[]
          constraints: string | null
          created_at: string
          goals: string[]
          id: string
          name: string
          organization_id: string | null
          sector: string | null
          stage: string | null
          updated_at: string
          user_id: string
          voice_notes: string | null
        }
        ComputedFields: never
        Insert: {
          channels?: string[]
          constraints?: string | null
          created_at?: string
          goals?: string[]
          id?: string
          name: string
          organization_id?: string | null
          sector?: string | null
          stage?: string | null
          updated_at?: string
          user_id: string
          voice_notes?: string | null
        }
        Update: {
          channels?: string[]
          constraints?: string | null
          created_at?: string
          goals?: string[]
          id?: string
          name?: string
          organization_id?: string | null
          sector?: string | null
          stage?: string | null
          updated_at?: string
          user_id?: string
          voice_notes?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "businesses_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      mentions: {
        Row: {
          author: string | null
          created_at: string
          external_url: string
          id: string
          intent: string | null
          matched_keyword: string | null
          organization_id: string | null
          platform: string
          posted_at: string | null
          score: number | null
          sentiment: string | null
          snippet: string
          status: string
          suggested_reply: string | null
          summary: string | null
          title: string | null
          updated_at: string
          urgency: number | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          author?: string | null
          created_at?: string
          external_url: string
          id?: string
          intent?: string | null
          matched_keyword?: string | null
          organization_id?: string | null
          platform: string
          posted_at?: string | null
          score?: number | null
          sentiment?: string | null
          snippet: string
          status?: string
          suggested_reply?: string | null
          summary?: string | null
          title?: string | null
          updated_at?: string
          urgency?: number | null
          user_id: string
        }
        Update: {
          author?: string | null
          created_at?: string
          external_url?: string
          id?: string
          intent?: string | null
          matched_keyword?: string | null
          organization_id?: string | null
          platform?: string
          posted_at?: string | null
          score?: number | null
          sentiment?: string | null
          snippet?: string
          status?: string
          suggested_reply?: string | null
          summary?: string | null
          title?: string | null
          updated_at?: string
          urgency?: number | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "mentions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      monitor_keywords: {
        Row: {
          created_at: string
          id: string
          keyword: string
          kind: string
          organization_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          keyword: string
          kind?: string
          organization_id?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          keyword?: string
          kind?: string
          organization_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "monitor_keywords_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      n8n_api_audit: {
        Row: {
          business_id: string | null
          created_at: string
          credential_id: string | null
          detail: string | null
          id: string
          operation: string
          organization_id: string | null
          outcome: string
          record_id: string | null
          status_code: number
        }
        ComputedFields: never
        Insert: {
          business_id?: string | null
          created_at?: string
          credential_id?: string | null
          detail?: string | null
          id?: string
          operation: string
          organization_id?: string | null
          outcome: string
          record_id?: string | null
          status_code: number
        }
        Update: {
          business_id?: string | null
          created_at?: string
          credential_id?: string | null
          detail?: string | null
          id?: string
          operation?: string
          organization_id?: string | null
          outcome?: string
          record_id?: string | null
          status_code?: number
        }
        Relationships: [
          {
            foreignKeyName: "n8n_api_audit_credential_id_fkey"
            columns: ["credential_id"]
            isOneToOne: false
            referencedRelation: "n8n_service_credentials"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "n8n_api_audit_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      n8n_api_rate: {
        Row: {
          credential_id: string
          hits: number
          window_start: string
        }
        ComputedFields: never
        Insert: {
          credential_id: string
          hits?: number
          window_start: string
        }
        Update: {
          credential_id?: string
          hits?: number
          window_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "n8n_api_rate_credential_id_fkey"
            columns: ["credential_id"]
            isOneToOne: false
            referencedRelation: "n8n_service_credentials"
            referencedColumns: ["id"]
          },
        ]
      }
      n8n_events: {
        Row: {
          business_id: string
          created_at: string
          event_type: string
          id: string
          idempotency_key: string
          initiating_user_id: string | null
          organization_id: string
          payload: NonNullable<Json>
          record_id: string
          record_type: string
          routed: boolean
        }
        ComputedFields: never
        Insert: {
          business_id: string
          created_at?: string
          event_type: string
          id?: string
          idempotency_key: string
          initiating_user_id?: string | null
          organization_id: string
          payload?: NonNullable<Json>
          record_id: string
          record_type: string
          routed?: boolean
        }
        Update: {
          business_id?: string
          created_at?: string
          event_type?: string
          id?: string
          idempotency_key?: string
          initiating_user_id?: string | null
          organization_id?: string
          payload?: NonNullable<Json>
          record_id?: string
          record_type?: string
          routed?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "n8n_events_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "org_businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "n8n_events_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      n8n_service_credentials: {
        Row: {
          business_id: string | null
          created_at: string
          created_by: string
          expires_at: string
          id: string
          last_used_at: string | null
          name: string
          organization_id: string
          rate_limit_per_minute: number
          revoked_at: string | null
          scopes: string[]
          token_hash: string
          token_prefix: string
        }
        ComputedFields: never
        Insert: {
          business_id?: string | null
          created_at?: string
          created_by: string
          expires_at: string
          id?: string
          last_used_at?: string | null
          name: string
          organization_id: string
          rate_limit_per_minute?: number
          revoked_at?: string | null
          scopes: string[]
          token_hash: string
          token_prefix: string
        }
        Update: {
          business_id?: string | null
          created_at?: string
          created_by?: string
          expires_at?: string
          id?: string
          last_used_at?: string | null
          name?: string
          organization_id?: string
          rate_limit_per_minute?: number
          revoked_at?: string | null
          scopes?: string[]
          token_hash?: string
          token_prefix?: string
        }
        Relationships: [
          {
            foreignKeyName: "n8n_service_credentials_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "org_businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "n8n_service_credentials_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      n8n_workflow_executions: {
        Row: {
          business_id: string
          completed_at: string | null
          created_at: string
          error_message: string | null
          event_id: string | null
          id: string
          is_test: boolean
          locked_until: string | null
          n8n_execution_id: string | null
          next_attempt_at: string
          organization_id: string
          result: Json | null
          retry_count: number
          started_at: string | null
          status: string
          workflow_key: string
        }
        ComputedFields: never
        Insert: {
          business_id: string
          completed_at?: string | null
          created_at?: string
          error_message?: string | null
          event_id?: string | null
          id?: string
          is_test?: boolean
          locked_until?: string | null
          n8n_execution_id?: string | null
          next_attempt_at?: string
          organization_id: string
          result?: Json | null
          retry_count?: number
          started_at?: string | null
          status?: string
          workflow_key: string
        }
        Update: {
          business_id?: string
          completed_at?: string | null
          created_at?: string
          error_message?: string | null
          event_id?: string | null
          id?: string
          is_test?: boolean
          locked_until?: string | null
          n8n_execution_id?: string | null
          next_attempt_at?: string
          organization_id?: string
          result?: Json | null
          retry_count?: number
          started_at?: string | null
          status?: string
          workflow_key?: string
        }
        Relationships: [
          {
            foreignKeyName: "n8n_workflow_executions_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "org_businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "n8n_workflow_executions_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "n8n_events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "n8n_workflow_executions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "n8n_workflow_executions_workflow_key_fkey"
            columns: ["workflow_key"]
            isOneToOne: false
            referencedRelation: "n8n_workflows"
            referencedColumns: ["workflow_key"]
          },
        ]
      }
      n8n_workflows: {
        Row: {
          agent_key: string | null
          configuration: NonNullable<Json>
          created_at: string
          description: string | null
          enabled: boolean
          event_type: string
          id: string
          last_test_status: string | null
          last_tested_at: string | null
          n8n_workflow_id: string | null
          updated_at: string
          workflow_key: string
          workflow_name: string
        }
        ComputedFields: never
        Insert: {
          agent_key?: string | null
          configuration?: NonNullable<Json>
          created_at?: string
          description?: string | null
          enabled?: boolean
          event_type: string
          id?: string
          last_test_status?: string | null
          last_tested_at?: string | null
          n8n_workflow_id?: string | null
          updated_at?: string
          workflow_key: string
          workflow_name: string
        }
        Update: {
          agent_key?: string | null
          configuration?: NonNullable<Json>
          created_at?: string
          description?: string | null
          enabled?: boolean
          event_type?: string
          id?: string
          last_test_status?: string | null
          last_tested_at?: string | null
          n8n_workflow_id?: string | null
          updated_at?: string
          workflow_key?: string
          workflow_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "n8n_workflows_agent_key_fkey"
            columns: ["agent_key"]
            isOneToOne: false
            referencedRelation: "agent_registry"
            referencedColumns: ["agent_key"]
          },
        ]
      }
      opportunities: {
        Row: {
          brief_id: string | null
          business_id: string | null
          content_edited: boolean
          created_at: string
          discovered_at: string
          id: string
          identity_active: boolean
          last_seen_at: string
          organization_id: string | null
          payload: NonNullable<Json>
          score: number
          source_agent: string
          source_key: string | null
          source_url: string | null
          status: string
          summary: string | null
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          brief_id?: string | null
          business_id?: string | null
          content_edited?: boolean
          created_at?: string
          discovered_at?: string
          id?: string
          identity_active?: boolean
          last_seen_at?: string
          organization_id?: string | null
          payload?: NonNullable<Json>
          score?: number
          source_agent: string
          source_key?: string | null
          source_url?: string | null
          status?: string
          summary?: string | null
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          brief_id?: string | null
          business_id?: string | null
          content_edited?: boolean
          created_at?: string
          discovered_at?: string
          id?: string
          identity_active?: boolean
          last_seen_at?: string
          organization_id?: string | null
          payload?: NonNullable<Json>
          score?: number
          source_agent?: string
          source_key?: string | null
          source_url?: string | null
          status?: string
          summary?: string | null
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "opportunities_brief_id_fkey"
            columns: ["brief_id"]
            isOneToOne: false
            referencedRelation: "briefs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "opportunities_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "opportunities_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      org_agent_execution_attempts: {
        Row: {
          actor_id: string | null
          agent_key: string
          attempted_at: string
          business_id: string
          execution_token: string | null
          id: string
          organization_id: string | null
          outcome: string
          reason: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          agent_key: string
          attempted_at?: string
          business_id: string
          execution_token?: string | null
          id?: string
          organization_id?: string | null
          outcome: string
          reason?: string | null
          user_id: string
        }
        Update: {
          actor_id?: string | null
          agent_key?: string
          attempted_at?: string
          business_id?: string
          execution_token?: string | null
          id?: string
          organization_id?: string | null
          outcome?: string
          reason?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "org_agent_execution_attempts_business_scope_fk"
            columns: ["business_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "org_businesses"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "org_agent_execution_attempts_organization_fk"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      org_agent_execution_limits: {
        Row: {
          agent_key: string
          business_id: string
          execution_token: string | null
          id: string
          last_started_at: string | null
          next_allowed_at: string | null
          organization_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          agent_key: string
          business_id: string
          execution_token?: string | null
          id?: string
          last_started_at?: string | null
          next_allowed_at?: string | null
          organization_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          agent_key?: string
          business_id?: string
          execution_token?: string | null
          id?: string
          last_started_at?: string | null
          next_allowed_at?: string | null
          organization_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "org_agent_execution_limits_business_scope_fk"
            columns: ["business_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "org_businesses"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "org_agent_execution_limits_organization_fk"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      org_agent_logs: {
        Row: {
          action: string
          agent: string
          brief_id: string | null
          business_id: string
          created_at: string
          detail: string | null
          id: string
          organization_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          agent: string
          brief_id?: string | null
          business_id: string
          created_at?: string
          detail?: string | null
          id?: string
          organization_id?: string | null
          user_id: string
        }
        Update: {
          action?: string
          agent?: string
          brief_id?: string | null
          business_id?: string
          created_at?: string
          detail?: string | null
          id?: string
          organization_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "org_agent_logs_brief_scope_fk"
            columns: ["brief_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "org_briefs"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "org_agent_logs_business_scope_fk"
            columns: ["business_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "org_businesses"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "org_agent_logs_organization_fk"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      org_agent_settings: {
        Row: {
          agent: string
          business_id: string | null
          created_at: string
          custom_prompt: string | null
          enabled: boolean
          id: string
          organization_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          agent: string
          business_id?: string | null
          created_at?: string
          custom_prompt?: string | null
          enabled?: boolean
          id?: string
          organization_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          agent?: string
          business_id?: string | null
          created_at?: string
          custom_prompt?: string | null
          enabled?: boolean
          id?: string
          organization_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "org_agent_settings_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "org_businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "org_agent_settings_organization_fk"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      org_brief_execution_claims: {
        Row: {
          business_date: string
          business_id: string
          lease_until: string | null
          organization_id: string | null
          state: string
          token: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          business_date: string
          business_id: string
          lease_until?: string | null
          organization_id?: string | null
          state?: string
          token?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          business_date?: string
          business_id?: string
          lease_until?: string | null
          organization_id?: string | null
          state?: string
          token?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "org_brief_execution_claims_business_scope_fk"
            columns: ["business_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "org_businesses"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "org_brief_execution_claims_organization_fk"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      org_briefs: {
        Row: {
          biggest_risk: string | null
          brief_date: string
          business_id: string
          created_at: string
          generation_revision: number
          id: string
          organization_id: string | null
          revenue_snapshot: NonNullable<Json>
          status: string
          summary: string | null
          todays_three: NonNullable<Json>
          top_opportunity: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          biggest_risk?: string | null
          brief_date?: string
          business_id: string
          created_at?: string
          generation_revision?: number
          id?: string
          organization_id?: string | null
          revenue_snapshot?: NonNullable<Json>
          status?: string
          summary?: string | null
          todays_three?: NonNullable<Json>
          top_opportunity?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          biggest_risk?: string | null
          brief_date?: string
          business_id?: string
          created_at?: string
          generation_revision?: number
          id?: string
          organization_id?: string | null
          revenue_snapshot?: NonNullable<Json>
          status?: string
          summary?: string | null
          todays_three?: NonNullable<Json>
          top_opportunity?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "org_briefs_business_scope_fk"
            columns: ["business_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "org_businesses"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "org_briefs_organization_fk"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      org_business_knowledge: {
        Row: {
          business_id: string
          content: string | null
          created_at: string
          id: string
          kind: string
          organization_id: string
          title: string
          updated_at: string
          url: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          business_id: string
          content?: string | null
          created_at?: string
          id?: string
          kind?: string
          organization_id: string
          title: string
          updated_at?: string
          url?: string | null
          user_id?: string
        }
        Update: {
          business_id?: string
          content?: string | null
          created_at?: string
          id?: string
          kind?: string
          organization_id?: string
          title?: string
          updated_at?: string
          url?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "org_business_knowledge_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "org_businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "org_business_knowledge_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      org_businesses: {
        Row: {
          archived_at: string | null
          challenges: string | null
          channels: string[]
          competitors: string | null
          constraints: string | null
          country: string | null
          created_at: string
          employee_range: string | null
          goals: string[]
          id: string
          location: string | null
          marketing_strategy: string | null
          name: string
          notification_preference: string
          operating_model: string | null
          operating_procedures: string | null
          organization_id: string | null
          products_services: string | null
          revenue_range: string | null
          sector: string | null
          stage: string | null
          target_customers: string | null
          updated_at: string
          user_id: string
          voice_notes: string | null
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          challenges?: string | null
          channels?: string[]
          competitors?: string | null
          constraints?: string | null
          country?: string | null
          created_at?: string
          employee_range?: string | null
          goals?: string[]
          id?: string
          location?: string | null
          marketing_strategy?: string | null
          name: string
          notification_preference?: string
          operating_model?: string | null
          operating_procedures?: string | null
          organization_id?: string | null
          products_services?: string | null
          revenue_range?: string | null
          sector?: string | null
          stage?: string | null
          target_customers?: string | null
          updated_at?: string
          user_id: string
          voice_notes?: string | null
        }
        Update: {
          archived_at?: string | null
          challenges?: string | null
          channels?: string[]
          competitors?: string | null
          constraints?: string | null
          country?: string | null
          created_at?: string
          employee_range?: string | null
          goals?: string[]
          id?: string
          location?: string | null
          marketing_strategy?: string | null
          name?: string
          notification_preference?: string
          operating_model?: string | null
          operating_procedures?: string | null
          organization_id?: string | null
          products_services?: string | null
          revenue_range?: string | null
          sector?: string | null
          stage?: string | null
          target_customers?: string | null
          updated_at?: string
          user_id?: string
          voice_notes?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "org_businesses_organization_fk"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      org_discovery_findings: {
        Row: {
          applied_value: string | null
          business_id: string
          confidence: number
          created_at: string
          decided_at: string | null
          decided_by: string | null
          evidence_snippet: string
          field_key: string
          id: string
          organization_id: string
          page_sha256: string | null
          previous_value: string | null
          replaced_existing: boolean | null
          run_id: string
          sealed: boolean
          source_url: string
          status: string
          suggested_value: string
          validation_status: string
        }
        ComputedFields: never
        Insert: {
          applied_value?: string | null
          business_id: string
          confidence: number
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          evidence_snippet: string
          field_key: string
          id?: string
          organization_id: string
          page_sha256?: string | null
          previous_value?: string | null
          replaced_existing?: boolean | null
          run_id: string
          sealed?: boolean
          source_url: string
          status?: string
          suggested_value: string
          validation_status: string
        }
        Update: {
          applied_value?: string | null
          business_id?: string
          confidence?: number
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          evidence_snippet?: string
          field_key?: string
          id?: string
          organization_id?: string
          page_sha256?: string | null
          previous_value?: string | null
          replaced_existing?: boolean | null
          run_id?: string
          sealed?: boolean
          source_url?: string
          status?: string
          suggested_value?: string
          validation_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "org_discovery_findings_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "org_businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "org_discovery_findings_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "org_discovery_findings_run"
            columns: ["run_id", "organization_id", "business_id"]
            isOneToOne: false
            referencedRelation: "org_discovery_runs"
            referencedColumns: ["id", "organization_id", "business_id"]
          },
        ]
      }
      org_discovery_reviews: {
        Row: {
          action: string
          applied_value: string | null
          business_id: string
          created_at: string
          evidence_origin: string
          evidence_snippet: string
          field_key: string
          finding_id: string
          id: string
          note: string | null
          organization_id: string
          previous_value: string | null
          replaced_existing: boolean
          reviewer_id: string
          run_id: string
          source_url: string
          suggested_value: string
        }
        ComputedFields: never
        Insert: {
          action: string
          applied_value?: string | null
          business_id: string
          created_at?: string
          evidence_origin?: string
          evidence_snippet: string
          field_key: string
          finding_id: string
          id?: string
          note?: string | null
          organization_id: string
          previous_value?: string | null
          replaced_existing?: boolean
          reviewer_id: string
          run_id: string
          source_url: string
          suggested_value: string
        }
        Update: {
          action?: string
          applied_value?: string | null
          business_id?: string
          created_at?: string
          evidence_origin?: string
          evidence_snippet?: string
          field_key?: string
          finding_id?: string
          id?: string
          note?: string | null
          organization_id?: string
          previous_value?: string | null
          replaced_existing?: boolean
          reviewer_id?: string
          run_id?: string
          source_url?: string
          suggested_value?: string
        }
        Relationships: [
          {
            foreignKeyName: "org_discovery_reviews_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "org_businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "org_discovery_reviews_finding_id_fkey"
            columns: ["finding_id"]
            isOneToOne: false
            referencedRelation: "org_discovery_findings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "org_discovery_reviews_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "org_discovery_reviews_run_id_fkey"
            columns: ["run_id"]
            isOneToOne: false
            referencedRelation: "org_discovery_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      org_discovery_runs: {
        Row: {
          business_id: string
          created_at: string
          discarded_count: number
          error_code: string | null
          error_message: string | null
          findings_count: number
          finished_at: string | null
          id: string
          lease_expires_at: string
          normalized_origin: string
          organization_id: string
          pages: NonNullable<Json>
          provider_mode: string
          seal: NonNullable<Json>
          seal_status: string
          sealed_at: string | null
          stage: string
          started_at: string
          status: string
          updated_at: string
          usage: NonNullable<Json>
          user_id: string
          website_url: string
        }
        ComputedFields: never
        Insert: {
          business_id: string
          created_at?: string
          discarded_count?: number
          error_code?: string | null
          error_message?: string | null
          findings_count?: number
          finished_at?: string | null
          id?: string
          lease_expires_at: string
          normalized_origin: string
          organization_id: string
          pages?: NonNullable<Json>
          provider_mode: string
          seal?: NonNullable<Json>
          seal_status?: string
          sealed_at?: string | null
          stage?: string
          started_at?: string
          status?: string
          updated_at?: string
          usage?: NonNullable<Json>
          user_id: string
          website_url: string
        }
        Update: {
          business_id?: string
          created_at?: string
          discarded_count?: number
          error_code?: string | null
          error_message?: string | null
          findings_count?: number
          finished_at?: string | null
          id?: string
          lease_expires_at?: string
          normalized_origin?: string
          organization_id?: string
          pages?: NonNullable<Json>
          provider_mode?: string
          seal?: NonNullable<Json>
          seal_status?: string
          sealed_at?: string | null
          stage?: string
          started_at?: string
          status?: string
          updated_at?: string
          usage?: NonNullable<Json>
          user_id?: string
          website_url?: string
        }
        Relationships: [
          {
            foreignKeyName: "org_discovery_runs_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "org_businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "org_discovery_runs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      org_mentions: {
        Row: {
          author: string | null
          business_id: string
          created_at: string
          external_url: string
          id: string
          intent: string | null
          matched_keyword: string | null
          organization_id: string | null
          platform: string
          posted_at: string | null
          score: number | null
          sentiment: string | null
          snippet: string
          status: string
          suggested_reply: string | null
          summary: string | null
          title: string | null
          updated_at: string
          urgency: number | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          author?: string | null
          business_id: string
          created_at?: string
          external_url: string
          id?: string
          intent?: string | null
          matched_keyword?: string | null
          organization_id?: string | null
          platform: string
          posted_at?: string | null
          score?: number | null
          sentiment?: string | null
          snippet: string
          status?: string
          suggested_reply?: string | null
          summary?: string | null
          title?: string | null
          updated_at?: string
          urgency?: number | null
          user_id: string
        }
        Update: {
          author?: string | null
          business_id?: string
          created_at?: string
          external_url?: string
          id?: string
          intent?: string | null
          matched_keyword?: string | null
          organization_id?: string | null
          platform?: string
          posted_at?: string | null
          score?: number | null
          sentiment?: string | null
          snippet?: string
          status?: string
          suggested_reply?: string | null
          summary?: string | null
          title?: string | null
          updated_at?: string
          urgency?: number | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "org_mentions_business_scope_fk"
            columns: ["business_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "org_businesses"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "org_mentions_organization_fk"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      org_monitor_keywords: {
        Row: {
          business_id: string
          created_at: string
          id: string
          keyword: string
          kind: string
          organization_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          business_id: string
          created_at?: string
          id?: string
          keyword: string
          kind?: string
          organization_id?: string | null
          user_id: string
        }
        Update: {
          business_id?: string
          created_at?: string
          id?: string
          keyword?: string
          kind?: string
          organization_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "org_monitor_keywords_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "org_businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "org_monitor_keywords_organization_fk"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      org_opportunities: {
        Row: {
          brief_id: string | null
          business_id: string
          content_edited: boolean
          created_at: string
          discovered_at: string
          id: string
          identity_active: boolean
          last_seen_at: string
          organization_id: string | null
          payload: NonNullable<Json>
          score: number
          source_agent: string
          source_key: string | null
          source_url: string | null
          status: string
          summary: string | null
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          brief_id?: string | null
          business_id: string
          content_edited?: boolean
          created_at?: string
          discovered_at?: string
          id?: string
          identity_active?: boolean
          last_seen_at?: string
          organization_id?: string | null
          payload?: NonNullable<Json>
          score?: number
          source_agent: string
          source_key?: string | null
          source_url?: string | null
          status?: string
          summary?: string | null
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          brief_id?: string | null
          business_id?: string
          content_edited?: boolean
          created_at?: string
          discovered_at?: string
          id?: string
          identity_active?: boolean
          last_seen_at?: string
          organization_id?: string | null
          payload?: NonNullable<Json>
          score?: number
          source_agent?: string
          source_key?: string | null
          source_url?: string | null
          status?: string
          summary?: string | null
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "org_opportunities_brief_scope_fk"
            columns: ["brief_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "org_briefs"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "org_opportunities_business_scope_fk"
            columns: ["business_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "org_businesses"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "org_opportunities_organization_fk"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      org_tasks: {
        Row: {
          agent: string | null
          brief_id: string | null
          business_id: string
          created_at: string
          delegated_by_agent: string | null
          delegated_to_agent: string | null
          detail: string | null
          due_date: string | null
          generated_key: string | null
          generation_revision: number | null
          id: string
          manually_modified: boolean
          organization_id: string | null
          priority: number
          source_execution_id: string | null
          status: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          agent?: string | null
          brief_id?: string | null
          business_id: string
          created_at?: string
          delegated_by_agent?: string | null
          delegated_to_agent?: string | null
          detail?: string | null
          due_date?: string | null
          generated_key?: string | null
          generation_revision?: number | null
          id?: string
          manually_modified?: boolean
          organization_id?: string | null
          priority?: number
          source_execution_id?: string | null
          status?: string
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          agent?: string | null
          brief_id?: string | null
          business_id?: string
          created_at?: string
          delegated_by_agent?: string | null
          delegated_to_agent?: string | null
          detail?: string | null
          due_date?: string | null
          generated_key?: string | null
          generation_revision?: number | null
          id?: string
          manually_modified?: boolean
          organization_id?: string | null
          priority?: number
          source_execution_id?: string | null
          status?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "org_tasks_brief_scope_fk"
            columns: ["brief_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "org_briefs"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "org_tasks_business_scope_fk"
            columns: ["business_id", "organization_id"]
            isOneToOne: false
            referencedRelation: "org_businesses"
            referencedColumns: ["id", "organization_id"]
          },
          {
            foreignKeyName: "org_tasks_delegated_by_agent_fkey"
            columns: ["delegated_by_agent"]
            isOneToOne: false
            referencedRelation: "agent_registry"
            referencedColumns: ["agent_key"]
          },
          {
            foreignKeyName: "org_tasks_delegated_to_agent_fkey"
            columns: ["delegated_to_agent"]
            isOneToOne: false
            referencedRelation: "agent_registry"
            referencedColumns: ["agent_key"]
          },
          {
            foreignKeyName: "org_tasks_organization_fk"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "org_tasks_source_execution_id_fkey"
            columns: ["source_execution_id"]
            isOneToOne: false
            referencedRelation: "agent_executions"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_audit: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          detail: NonNullable<Json>
          id: string
          organization_id: string
          subject_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          detail?: NonNullable<Json>
          id?: string
          organization_id: string
          subject_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          detail?: NonNullable<Json>
          id?: string
          organization_id?: string
          subject_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "organization_audit_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_execution_policies: {
        Row: {
          agent_key: string
          cooldown_seconds: number
          organization_id: string
        }
        ComputedFields: never
        Insert: {
          agent_key: string
          cooldown_seconds: number
          organization_id: string
        }
        Update: {
          agent_key?: string
          cooldown_seconds?: number
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_execution_policies_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_invitations: {
        Row: {
          accepted_by: string | null
          created_at: string
          email: string
          expires_at: string
          id: string
          invited_by: string
          organization_id: string
          role: string
          status: string
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          accepted_by?: string | null
          created_at?: string
          email: string
          expires_at: string
          id?: string
          invited_by: string
          organization_id: string
          role: string
          status?: string
          token_hash: string
        }
        Update: {
          accepted_by?: string | null
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invited_by?: string
          organization_id?: string
          role?: string
          status?: string
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_invitations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_legacy_mapping: {
        Row: {
          organization_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          organization_id: string
          user_id: string
        }
        Update: {
          organization_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_legacy_mapping_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_memberships: {
        Row: {
          created_at: string
          id: string
          invited_by: string | null
          joined_at: string | null
          organization_id: string
          role: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          invited_by?: string | null
          joined_at?: string | null
          organization_id: string
          role: string
          status?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          invited_by?: string | null
          joined_at?: string | null
          organization_id?: string
          role?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_memberships_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_preferences: {
        Row: {
          business_id: string | null
          organization_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          business_id?: string | null
          organization_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          business_id?: string | null
          organization_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_preferences_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          country: string | null
          created_at: string
          id: string
          industry: string | null
          logo_url: string | null
          name: string
          slug: string
          status: string
          timezone: string
          updated_at: string
          wake_hour: number
        }
        ComputedFields: never
        Insert: {
          country?: string | null
          created_at?: string
          id?: string
          industry?: string | null
          logo_url?: string | null
          name: string
          slug: string
          status?: string
          timezone?: string
          updated_at?: string
          wake_hour?: number
        }
        Update: {
          country?: string | null
          created_at?: string
          id?: string
          industry?: string | null
          logo_url?: string | null
          name?: string
          slug?: string
          status?: string
          timezone?: string
          updated_at?: string
          wake_hour?: number
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          full_name: string | null
          id: string
          onboarded_at: string | null
          timezone: string
          updated_at: string
          wake_hour: number
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          full_name?: string | null
          id: string
          onboarded_at?: string | null
          timezone?: string
          updated_at?: string
          wake_hour?: number
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          full_name?: string | null
          id?: string
          onboarded_at?: string | null
          timezone?: string
          updated_at?: string
          wake_hour?: number
        }
        Relationships: []
      }
      tasks: {
        Row: {
          agent: string | null
          brief_id: string | null
          created_at: string
          detail: string | null
          due_date: string | null
          generated_key: string | null
          generation_revision: number | null
          id: string
          manually_modified: boolean
          organization_id: string | null
          priority: number
          status: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          agent?: string | null
          brief_id?: string | null
          created_at?: string
          detail?: string | null
          due_date?: string | null
          generated_key?: string | null
          generation_revision?: number | null
          id?: string
          manually_modified?: boolean
          organization_id?: string | null
          priority?: number
          status?: string
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          agent?: string | null
          brief_id?: string | null
          created_at?: string
          detail?: string | null
          due_date?: string | null
          generated_key?: string | null
          generation_revision?: number | null
          id?: string
          manually_modified?: boolean
          organization_id?: string | null
          priority?: number
          status?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "tasks_brief_id_fkey"
            columns: ["brief_id"]
            isOneToOne: false
            referencedRelation: "briefs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      automation_platform_workflow_directory: {
        Row: {
          enabled: boolean | null
          id: string | null
          name: string | null
          trigger_event: string | null
        }
        ComputedFields: never
        Insert: {
          enabled?: boolean | null
          id?: string | null
          name?: string | null
          trigger_event?: string | null
        }
        Update: {
          enabled?: boolean | null
          id?: string | null
          name?: string | null
          trigger_event?: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      d1_decide_finding: {
        Args: {
          p_action: string
          p_confirm_replace: boolean
          p_finding: string
          p_note: string
          p_value: string
        }
        Returns: Json
      }
      d1_field_max: { Args: { p_field: string }; Returns: number }
      d1_finish_discovery: {
        Args: {
          p_discarded: number
          p_error_code: string
          p_error_message: string
          p_findings: Json
          p_pages: Json
          p_run: string
          p_status: string
          p_usage: Json
        }
        Returns: Json
      }
      d1_progress_discovery: {
        Args: { p_pages: Json; p_run: string; p_stage: string }
        Returns: boolean
      }
      d1_seal_discovery: {
        Args: {
          p_discarded: number
          p_error_code: string
          p_error_message: string
          p_findings: Json
          p_pages: Json
          p_run: string
          p_seal: Json
          p_status: string
          p_usage: Json
        }
        Returns: Json
      }
      d1_seal_progress: {
        Args: { p_pages: Json; p_run: string; p_stage: string }
        Returns: boolean
      }
      d1_start_discovery: {
        Args: {
          p_business: string
          p_mode: string
          p_org: string
          p_origin: string
          p_url: string
        }
        Returns: Json
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      p1_admin_execution: {
        Args: {
          p_agent: string
          p_business: string
          p_reason: string
          p_reset: boolean
          p_seconds: number
        }
        Returns: undefined
      }
      p1_agent_enabled: {
        Args: { p_agent: string; p_user: string }
        Returns: boolean
      }
      p1_agent_role: { Args: { value: string }; Returns: string }
      p1_assert_owner: {
        Args: { p_business: string; p_user: string }
        Returns: undefined
      }
      p1_canonical_url: { Args: { value: string }; Returns: string }
      p1_claim_brief: {
        Args: {
          p_business: string
          p_date: string
          p_regenerate?: boolean
          p_user: string
        }
        Returns: Json
      }
      p1_commit_brief: {
        Args: {
          p_business: string
          p_date: string
          p_output: Json
          p_token: string
          p_user: string
        }
        Returns: string
      }
      p1_finish_agent: {
        Args: {
          p_agent: string
          p_business: string
          p_outcome: string
          p_token: string
          p_user: string
        }
        Returns: undefined
      }
      p1_release_brief: {
        Args: {
          p_business: string
          p_date: string
          p_token: string
          p_user: string
        }
        Returns: undefined
      }
      p1_reserve_agent: {
        Args: { p_agent: string; p_business: string; p_user: string }
        Returns: Json
      }
      p1_save_opportunities: {
        Args: {
          p_brief?: string
          p_business: string
          p_items: Json
          p_user: string
        }
        Returns: Json
      }
      p2_accept_invite: { Args: { p_token: string }; Returns: string }
      p2_admin_execution: {
        Args: {
          p_agent: string
          p_business: string
          p_reason: string
          p_reset: boolean
          p_seconds: number
        }
        Returns: undefined
      }
      p2_agent_enabled: {
        Args: { p_agent: string; p_user: string }
        Returns: boolean
      }
      p2_assert_owner: {
        Args: { p_business: string; p_user: string }
        Returns: undefined
      }
      p2_change_membership: {
        Args: {
          p_org: string
          p_role: string
          p_status: string
          p_user: string
        }
        Returns: undefined
      }
      p2_claim_brief: {
        Args: {
          p_business: string
          p_date: string
          p_regenerate?: boolean
          p_user: string
        }
        Returns: Json
      }
      p2_commit_brief: {
        Args: {
          p_business: string
          p_date: string
          p_output: Json
          p_token: string
          p_user: string
        }
        Returns: string
      }
      p2_create_organization: {
        Args: { p_name: string; p_timezone?: string }
        Returns: string
      }
      p2_finish_agent: {
        Args: {
          p_agent: string
          p_business: string
          p_outcome: string
          p_token: string
          p_user: string
        }
        Returns: undefined
      }
      p2_invite: {
        Args: { p_email: string; p_org: string; p_role: string }
        Returns: Json
      }
      p2_log_agent: {
        Args: {
          p_action: string
          p_agent: string
          p_business: string
          p_detail: string
        }
        Returns: undefined
      }
      p2_member_directory: {
        Args: { p_org: string }
        Returns: {
          full_name: string
          id: string
          role: string
          status: string
          user_id: string
        }[]
      }
      p2_preservation_check: {
        Args: Record<PropertyKey, never>
        Returns: {
          copied_count: number
          legacy_count: number
          mismatches: number
          table_name: string
        }[]
      }
      p2_release_brief: {
        Args: {
          p_business: string
          p_date: string
          p_token: string
          p_user: string
        }
        Returns: undefined
      }
      p2_require_admin: { Args: { p_org: string }; Returns: string }
      p2_reserve_agent: {
        Args: { p_agent: string; p_business: string; p_user: string }
        Returns: Json
      }
      p2_revoke_invite: {
        Args: { p_id: string; p_org: string }
        Returns: undefined
      }
      p2_role: { Args: { p_org: string }; Returns: string }
      p2_save_opportunities: {
        Args: {
          p_brief?: string
          p_business: string
          p_items: Json
          p_user: string
        }
        Returns: Json
      }
      p2_update_organization: {
        Args: { p_data: Json; p_org: string }
        Returns: undefined
      }
      p4_agent_paused: {
        Args: { p_agent: string; p_business: string; p_org: string }
        Returns: boolean
      }
      p4_assert_scope: {
        Args: { p_business: string; p_org: string }
        Returns: undefined
      }
      p4_delegate_task: {
        Args: {
          p_detail?: string
          p_execution: string
          p_priority?: number
          p_task?: string
          p_title: string
          p_to_agent: string
        }
        Returns: string
      }
      p4_enqueue_integration: {
        Args: { p_execution: string; p_payload?: Json; p_type: string }
        Returns: string
      }
      p4_finish_execution: {
        Args: {
          p_brief?: string
          p_cost?: number
          p_error?: string
          p_id: string
          p_output?: string
          p_status: string
        }
        Returns: undefined
      }
      p4_purge_executions: { Args: { p_days?: number }; Returns: number }
      p4_reconcile_stale_executions: {
        Args: { p_business: string; p_minutes?: number; p_org: string }
        Returns: number
      }
      p4_record_execution_usage: {
        Args: { p_id: string; p_usage: Json }
        Returns: undefined
      }
      p4_start_execution: {
        Args: {
          p_agent: string
          p_business: string
          p_idempotency_key?: string
          p_input?: string
          p_org: string
          p_parent?: string
          p_retry_of?: string
          p_trigger: string
        }
        Returns: Json
      }
      p5_authorize_service: {
        Args: { p_business: string; p_scope: string; p_token_hash: string }
        Returns: Json
      }
      p5_claim_deliveries: {
        Args: { p_limit?: number }
        Returns: {
          business_id: string
          completed_at: string | null
          created_at: string
          error_message: string | null
          event_id: string | null
          id: string
          is_test: boolean
          locked_until: string | null
          n8n_execution_id: string | null
          next_attempt_at: string
          organization_id: string
          result: Json | null
          retry_count: number
          started_at: string | null
          status: string
          workflow_key: string
        }[]
        SetofOptions: {
          from: "*"
          to: "n8n_workflow_executions"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      p5_emit: {
        Args: {
          p_business: string
          p_key: string
          p_org: string
          p_payload: Json
          p_record: string
          p_record_type: string
          p_type: string
          p_user: string
        }
        Returns: string
      }
      p5_finish_delivery: {
        Args: {
          p_error?: string
          p_id: string
          p_max_retries?: number
          p_n8n_execution?: string
          p_ok: boolean
        }
        Returns: string
      }
      p56_claim: {
        Args: { p_generation: string; p_limit?: number; p_provider?: string }
        Returns: {
          attempt_count: number
          business_id: string
          completed_at: string | null
          created_at: string
          delivery_generation: string
          event_id: string
          held: boolean
          hold_reason: string | null
          id: string
          is_test: boolean
          last_error: string | null
          last_status_code: number | null
          lease_token: string | null
          legacy_id: string | null
          locked_until: string | null
          max_attempts: number
          next_attempt_at: string
          organization_id: string
          provider: string
          provider_reference: string | null
          replay_token: string | null
          resolution_note: string | null
          resolved_at: string | null
          resolved_by: string | null
          result: Json | null
          started_at: string | null
          status: string
          workflow_id: string
        }[]
        SetofOptions: {
          from: "*"
          to: "automation_deliveries"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      p56_cleanup: { Args: Record<PropertyKey, never>; Returns: Json }
      p56_expire: { Args: Record<PropertyKey, never>; Returns: number }
      p56_finish: {
        Args: {
          p_error?: string
          p_http?: number
          p_id: string
          p_key_id?: string
          p_ok: boolean
          p_reference?: string
          p_token: string
        }
        Returns: string
      }
      p56_hold_unknown: {
        Args: { p_id: string; p_token: string }
        Returns: string
      }
      p56_inbound: {
        Args: {
          p_action: string
          p_body: Json
          p_fingerprint: string
          p_hash: string
          p_key: string
        }
        Returns: Json
      }
      p56_native: { Args: { p_id: string; p_token: string }; Returns: Json }
      p56_recover: {
        Args: {
          p_action: string
          p_business: string
          p_evidence?: string
          p_id: string
          p_note: string
          p_org: string
        }
        Returns: string
      }
    }
    Enums: {
      app_role: "admin" | "moderator" | "user"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "moderator", "user"],
    },
  },
} as const
