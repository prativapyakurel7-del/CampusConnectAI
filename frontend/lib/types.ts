export interface User {
  id: string;
  name: string;
  email: string;
  role: string;
  department?: string;
  bio?: string;
  created_at?: string;
}

export interface Course {
  id: string;
  title: string;
  code?: string;
  description?: string;
  credits?: number;
  category?: string;
  schedule?: string;
  capacity?: number;
  enrolled_count?: number;
  lecturer_name?: string;
  enrolled_at?: string;
}

export interface EventItem {
  id: string;
  title: string;
  description?: string;
  location?: string;
  category?: string;
  capacity?: number;
  starts_at?: string;
  rsvp_count?: number;
  created_by_name?: string;
  rsvp_at?: string;
}

export interface Notification {
  id: string;
  type: string;
  title: string;
  message: string;
  read: boolean;
  created_at: string;
}

export interface Recommendation {
  interests: string[];
  courses: (Course & { score: number; reason: string })[];
  events: (EventItem & { score: number; reason: string })[];
}
