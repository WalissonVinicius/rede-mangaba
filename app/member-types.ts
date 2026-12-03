export type Member = {
  id: string;
  name: string;
  photo?: string;
  role: string;
  organization: string;
  location: string;
  bio: string;
  skills: string[];
  links: { label: string; url: string }[];
};

