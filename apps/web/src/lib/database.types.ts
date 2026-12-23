// Tipe skema database. Regenerasi dengan: pnpm --filter @gilir/web gen:types
// (supabase gen types typescript --local). Disesuaikan manual dengan supabase/migrations.

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type Row<T> = T;
type Insert<T, Optional extends keyof T> = Omit<T, Optional> & Partial<Pick<T, Optional>>;

type StaffRow = {
  user_id: string;
  full_name: string;
  role: Database['public']['Enums']['staff_role'];
  is_active: boolean;
  created_at: string;
  updated_at: string;
};
type StudentRow = {
  id: string;
  nickname: string;
  full_name: string | null;
  status: Database['public']['Enums']['member_status'];
  joined_on: string;
  left_on: string | null;
  created_at: string;
  updated_at: string;
};
type UnavailabilityRow = {
  id: string;
  student_id: string;
  kind: Database['public']['Enums']['unavail_kind'];
  starts_on: string;
  ends_on: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
};
type ShiftDefinitionRow = { shift: number; label: string; time_range: string };
type NightRow = {
  night_date: string;
  status: Database['public']['Enums']['schedule_status'];
  random_mode: boolean;
  seed: number | null;
  algorithm_version: string;
  published_at: string | null;
  published_by: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  revision: string;
};
type AssignmentRow = { night_date: string; shift: number; slot: number; student_id: string };
type ChoreDutyRow = {
  id: string;
  kind: Database['public']['Enums']['chore_kind'];
  student_id: string;
  done_on: string;
  /** Null = tidak diingat, atau rosok yang tidak memakai tempat. */
  place_id: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
};
type ManualDutyRow = {
  id: string;
  student_id: string;
  night_date: string;
  shift: number;
  created_by: string;
  created_at: string;
  updated_at: string;
};
type WaTemplateRow = { id: number; body: string; updated_by: string | null; updated_at: string };
type AuditRow = {
  id: number;
  actor_id: string | null;
  action: string;
  table_name: string;
  row_key: string | null;
  old_data: Json | null;
  new_data: Json | null;
  reason: string | null;
  created_at: string;
};
type ChoreSettingsRow = {
  kind: Database['public']['Enums']['chore_kind'];
  start_weekday: number;
  due_days: number;
  due_time: string;
  template: string | null;
  updated_by: string | null;
  updated_at: string;
};
type ChorePlaceRow = {
  id: string;
  kind: Database['public']['Enums']['chore_kind'];
  name: string;
  sort_order: number;
  is_active: boolean;
  people: number;
  note: string | null;
  is_scrap: boolean;
  created_at: string;
  updated_at: string;
};
type ChoreRoundRow = {
  id: string;
  kind: Database['public']['Enums']['chore_kind'];
  starts_on: string;
  due_on: string;
  due_time: string;
  status: Database['public']['Enums']['schedule_status'];
  seed: number | null;
  algorithm_version: string;
  revision: string;
  published_at: string | null;
  published_by: string | null;
  created_by: string;
  created_at: string;
};
type ChoreAssignmentRow = {
  round_id: string;
  /** Null hanya untuk rosok. */
  place_id: string | null;
  student_id: string;
};
type ChoreLimitsRow = {
  student_id: string;
  skip_kinds: Database['public']['Enums']['chore_kind'][];
  avoid_places: string[];
  updated_at: string;
};
type StudentStatsRow = {
  student_id: string;
  total_duties: number;
  last_duty_date: string | null;
  last_shift: number | null;
  shift1_count: number;
  shift2_count: number;
  shift3_count: number;
};

export interface Database {
  public: {
    Tables: {
      staff: {
        Row: Row<StaffRow>;
        Insert: Insert<StaffRow, 'is_active' | 'created_at' | 'updated_at'>;
        Update: Partial<Pick<StaffRow, 'full_name' | 'role' | 'is_active'>>;
        Relationships: [];
      };
      students: {
        Row: Row<StudentRow>;
        Insert: Insert<
          StudentRow,
          'id' | 'full_name' | 'status' | 'joined_on' | 'left_on' | 'created_at' | 'updated_at'
        >;
        Update: Partial<StudentRow>;
        Relationships: [];
      };
      unavailabilities: {
        Row: Row<UnavailabilityRow>;
        Insert: Insert<
          UnavailabilityRow,
          'id' | 'ends_on' | 'created_by' | 'created_at' | 'updated_at'
        >;
        Update: Partial<UnavailabilityRow>;
        Relationships: [
          {
            foreignKeyName: 'unavailabilities_student_id_fkey';
            columns: ['student_id'];
            isOneToOne: false;
            referencedRelation: 'students';
            referencedColumns: ['id'];
          },
        ];
      };
      shift_definitions: {
        Row: Row<ShiftDefinitionRow>;
        Insert: ShiftDefinitionRow;
        Update: Partial<ShiftDefinitionRow>;
        Relationships: [];
      };
      nights: { Row: Row<NightRow>; Insert: never; Update: never; Relationships: [] };
      assignments: {
        Row: Row<AssignmentRow>;
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: 'assignments_student_id_fkey';
            columns: ['student_id'];
            isOneToOne: false;
            referencedRelation: 'students';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'assignments_night_date_fkey';
            columns: ['night_date'];
            isOneToOne: false;
            referencedRelation: 'nights';
            referencedColumns: ['night_date'];
          },
        ];
      };
      manual_duties: { Row: Row<ManualDutyRow>; Insert: never; Update: never; Relationships: [] };
      wa_template: {
        Row: Row<WaTemplateRow>;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      chore_settings: {
        Row: Row<ChoreSettingsRow>;
        Insert: never;
        Update: Partial<
          Pick<ChoreSettingsRow, 'start_weekday' | 'due_days' | 'due_time' | 'template'>
        >;
        Relationships: [];
      };
      chore_places: {
        Row: Row<ChorePlaceRow>;
        Insert: Pick<ChorePlaceRow, 'kind' | 'name' | 'sort_order' | 'people'> & {
          note?: string | null;
          is_scrap?: boolean;
        };
        Update: Partial<
          Pick<ChorePlaceRow, 'name' | 'sort_order' | 'is_active' | 'people' | 'note' | 'is_scrap'>
        >;
        Relationships: [];
      };
      chore_duties: { Row: Row<ChoreDutyRow>; Insert: never; Update: never; Relationships: [] };
      chore_limits: { Row: Row<ChoreLimitsRow>; Insert: never; Update: never; Relationships: [] };
      chore_rounds: { Row: Row<ChoreRoundRow>; Insert: never; Update: never; Relationships: [] };
      chore_assignments: {
        Row: Row<ChoreAssignmentRow>;
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: 'chore_assignments_round_id_fkey';
            columns: ['round_id'];
            isOneToOne: false;
            referencedRelation: 'chore_rounds';
            referencedColumns: ['id'];
          },
        ];
      };
      audit_log: { Row: Row<AuditRow>; Insert: never; Update: never; Relationships: [] };
    };
    Views: {
      student_stats: { Row: Row<StudentStatsRow>; Relationships: [] };
    };
    Functions: {
      save_drafts: { Args: { p_drafts: Json }; Returns: undefined };
      delete_draft: { Args: { p_night: string; p_revision: string }; Returns: undefined };
      publish_nights: { Args: { p_nights: string[]; p_revisions: string[] }; Returns: undefined };
      unpublish_night: { Args: { p_night: string; p_reason: string }; Returns: undefined };
      replace_in_night: {
        Args: { p_night: string; p_slots: Json; p_reason: string; p_revision: string };
        Returns: undefined;
      };
      correct_past_night: {
        Args: { p_night: string; p_slots: Json; p_reason: string; p_revision: string };
        Returns: undefined;
      };
      add_staff: {
        Args: {
          p_email: string;
          p_full_name: string;
          p_role: Database['public']['Enums']['staff_role'];
          p_section?: Database['public']['Enums']['staff_section'] | null;
        };
        Returns: string;
      };
      save_manual_duty: {
        Args: {
          p_id: string | null;
          p_student: string;
          p_night: string;
          p_shift: number;
          p_reason: string;
          p_seen: string | null;
        };
        Returns: undefined;
      };
      delete_manual_duty: {
        Args: { p_id: string; p_reason: string; p_seen: string };
        Returns: undefined;
      };
      save_wa_template: { Args: { p_body: string; p_seen: string | null }; Returns: undefined };
      save_chore_drafts: {
        Args: { p_kind: Database['public']['Enums']['chore_kind']; p_rounds: Json };
        Returns: undefined;
      };
      publish_chore_rounds: {
        Args: { p_rounds: string[]; p_revisions: string[] };
        Returns: undefined;
      };
      replace_in_chore: {
        Args: {
          p_round: string;
          p_place: string;
          p_student: string;
          p_reason: string;
          p_revision: string;
          p_later_round: string | null;
          p_later_revision: string | null;
        };
        Returns: undefined;
      };
      revise_chore_round: {
        Args: { p_round: string; p_slots: Json; p_reason: string; p_revision: string };
        Returns: undefined;
      };
      delete_chore_round: {
        Args: { p_round: string; p_reason: string; p_revision: string };
        Returns: undefined;
      };
      save_chore_duty: {
        Args: {
          p_id: string | null;
          p_kind: Database['public']['Enums']['chore_kind'];
          p_student: string;
          p_date: string;
          p_place: string | null;
          p_place_name: string | null;
          p_reason: string | null;
          p_seen: string | null;
        };
        Returns: undefined;
      };
      save_chore_limits: {
        Args: {
          p_student: string;
          p_skip_kinds: Database['public']['Enums']['chore_kind'][];
          p_avoid_places: string[];
          p_seen: string | null;
        };
        Returns: undefined;
      };
      delete_chore_duty: {
        Args: { p_id: string; p_reason: string; p_seen: string };
        Returns: undefined;
      };
      record_past_chore: {
        Args: { p_kind: Database['public']['Enums']['chore_kind']; p_date: string; p_slots: Json };
        Returns: undefined;
      };
      list_staff: {
        Args: Record<string, never>;
        Returns: {
          user_id: string;
          full_name: string;
          role: Database['public']['Enums']['staff_role'];
          section: Database['public']['Enums']['staff_section'];
          is_active: boolean;
          email: string;
          last_sign_in_at: string | null;
        }[];
      };
      current_staff_role: {
        Args: Record<string, never>;
        Returns: Database['public']['Enums']['staff_role'] | null;
      };
      current_staff_section: {
        Args: Record<string, never>;
        Returns: Database['public']['Enums']['staff_section'] | null;
      };
      manageable_sections: {
        Args: Record<string, never>;
        Returns: Database['public']['Enums']['staff_section'][];
      };
      today_wib: { Args: Record<string, never>; Returns: string };
    };
    Enums: {
      member_status: 'active' | 'alumni';
      unavail_kind: 'izin' | 'cuti' | 'sakit';
      schedule_status: 'draft' | 'published';
      staff_role: 'admin' | 'operator';
      chore_kind: 'bathroom' | 'weekly' | 'tank' | 'scrap';
      staff_section: 'security' | 'cleaning';
    };
    CompositeTypes: Record<string, never>;
  };
}
