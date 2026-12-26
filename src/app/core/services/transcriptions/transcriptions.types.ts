/**
 * Types and interfaces for transcription services
 */

export interface TranscriptionJob {
  id: string;
  createdAt: string;
  updatedAt: string;
  userId: string;
  referenceId: string;
  title: string;
  originalFilename: string;
  filePath?: string;
  fileSize: string | number;
  durationSeconds: number;
  language: string;
  statusId: number;
  transcriptionText?: string | null;
  confidenceScore?: number | null;
  wordCount?: number | null;
  processingStartedAt?: string | null;
  processingCompletedAt?: string | null;
  errorMessage: string | null;
  metadata: Record<string, unknown> | null;
  editedTranscript?: EditedTranscriptPayload | null;
  isDeleted?: boolean;
  deletedAt: string | null;
}

export interface TranscriptionStatus {
  id: number;
  name: string;
  description: string;
}

export function liveInfo(job: TranscriptionJob | null) {
  if (job?.metadata?.['source'] !== 'realtime') return null;
  return {
    hasAudio: job.metadata['hasAudio'] === true,
    interrupted: job.metadata['interrupted'] === true,
  };
}

export const TRANSCRIPTION_STATUSES: TranscriptionStatus[] = [
  { id: 1, name: 'OK', description: 'Transcripción aceptada' },
  { id: 2, name: 'Pendiente', description: 'Transcripción pendiente' },
  { id: 3, name: 'Completado', description: 'Transcripción completada' },
  { id: 4, name: 'Error', description: 'Error en la transcripción' },
  { id: 5, name: 'Cancelado', description: 'Transcripción cancelada' },
];

export const TRANSCRIPTION_STATUS_IDS = {
  OK: 1,
  PENDING: 2,
  DONE: 3,
  FAILED: 4,
  CANCELED: 5,
} as const;

export type DeleteJobResponse = {
  jobId: string;
};

export interface ListParams {
  page?: number;
  pageSize?: number;
  search?: string;
  status?: string;
}

/**
 * Response type for creating a new transcription job.
 * Contains only the fields returned immediately after job creation.
 */
export type CreateJobResponse = Pick<
  TranscriptionJob,
  | 'id'
  | 'referenceId'
  | 'title'
  | 'originalFilename'
  | 'filePath'
  | 'fileSize'
  | 'durationSeconds'
  | 'language'
  | 'statusId'
  | 'createdAt'
  | 'updatedAt'
  | 'userId'
>;

// Speechmatics transcript response interfaces
export interface TranscriptAlternative {
  confidence?: number | null;
  content: string;
  language?: string;
  speaker?: string;
}

export interface TranscriptResult {
  untimed?: boolean;
  alternatives: TranscriptAlternative[];
  end_time: number;
  start_time: number;
  type: 'word' | 'punctuation' | 'entity';
  attaches_to?: 'previous' | 'next' | 'both' | 'none';
  is_eos?: boolean;
  channel?: string;
  volume?: number;
  written_form?: TranscriptResult[];
  spoken_form?: TranscriptResult[];
}

export interface EditedTranscriptPayload {
  results: TranscriptResult[];
}

export interface SaveEditedTranscriptRequest {
  editedTranscript: EditedTranscriptPayload;
}

export interface SaveEditedTranscriptResponse {
  statusCode?: number;
  message?: string;
}

export interface MediaUrlResponse {
  mediaUrl: string;
  expiresIn: number;
  mediaType: 'audio' | 'video';
  mimeType: string;
}

export interface TranscriptFeatureError {
  type: string;
  message: string;
}

export interface TranscriptTranslationSegment {
  start_time?: number;
  end_time?: number;
  content: string;
  speaker?: string;
  channel?: string;
}

export interface TranscriptResponse {
  format: string;
  job: {
    created_at: string;
    data_name: string;
    duration: number;
    id: string;
  };
  metadata: {
    created_at: string;
    language_pack_info: {
      adapted: boolean;
      itn: boolean;
      language_description: string;
      word_delimiter: string;
      writing_direction: string;
    };
    orchestrator_version: string;
    transcription_config: {
      language: string;
      operating_point: string;
    };
    translation_config?: {
      target_languages: string[];
    };
    summarization_config?: {
      content_type?: 'auto' | 'informative' | 'conversational';
      summary_length?: 'brief' | 'detailed';
      summary_type?: 'paragraphs' | 'bullets';
    };
    translation_errors?: TranscriptFeatureError[];
    summarization_errors?: TranscriptFeatureError[];
    type: string;
  };
  results: TranscriptResult[];
  translations?: Record<string, TranscriptTranslationSegment[]>;
  summary?: {
    content: string;
  };
}

export interface PreviewPosition {
  jobId: string;
  seconds: number;
  playing: boolean;
  rate: number;
}
