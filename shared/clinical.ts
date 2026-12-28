export function bodyMassIndex(weightKg: number | null, heightCm: number | null): number | null {
  if (!weightKg || !heightCm || heightCm <= 0) {
    return null
  }

  const meters = heightCm / 100
  return Math.round((weightKg / (meters * meters)) * 10) / 10
}

export interface PrescriptionPreset {
  id: string
  label: string
  lines: {
    medication: string
    dosage: string
    frequency: string
    duration: string
    instructions: string
  }[]
}

export const prescriptionPresets: PrescriptionPreset[] = [
  {
    id: 'pain',
    label: 'Douleur',
    lines: [
      {
        medication: 'Paracétamol 1 g',
        dosage: '1 comprimé',
        frequency: '3 fois par jour',
        duration: '3 jours',
        instructions: 'En cas de douleur, espacer les prises de 6 heures',
      },
    ],
  },
  {
    id: 'respiratory',
    label: 'Voies respiratoires',
    lines: [
      {
        medication: 'Sérum physiologique',
        dosage: '1 lavage',
        frequency: '3 fois par jour',
        duration: '5 jours',
        instructions: 'Lavage nasal',
      },
    ],
  },
  {
    id: 'pressure',
    label: 'Suivi tension',
    lines: [
      {
        medication: 'Traitement habituel',
        dosage: 'Selon ordonnance en cours',
        frequency: '1 fois par jour',
        duration: '30 jours',
        instructions: 'À prendre le matin, contrôle tensionnel dans 1 mois',
      },
    ],
  },
]
