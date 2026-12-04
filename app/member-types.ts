export type Member = {
  id: string;
  name: string;
  joinedAt?: string;
  photo?: string;
  offers?: string;
  looking?: string;
  role: string;
  organization: string;
  location: string;
  bio: string;
  skills: string[];
  links: { label: string; url: string }[];
};

