// Tipos dos registros de varrição (módulo anterior), usados pelo histórico e pelo arquivo mensal.
export type Operation = {
  id: string;
  date: string;
  created: string;
  name: string;
  team: string;
  street: string;
  neighborhood: string;
  segment: string;
  notes: string;
  photos: string[];
};
export type OperationFields = Omit<Operation, 'id' | 'created' | 'photos'>;
export interface OperationsClient {
  available: boolean;
  list(start: string, end: string): Promise<Operation[]>;
  save(fields: OperationFields, id: string, photos: Blob[]): Promise<void>;
  photoUrl(id: string): string;
}
