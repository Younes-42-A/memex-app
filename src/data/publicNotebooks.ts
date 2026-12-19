import alg1Cover from '../imgnotebook/ALG1 - Algebra 1.jpg'
import am1Cover from '../imgnotebook/AM1 - mathematical Analysis 1.jpg'
import asd1Cover from '../imgnotebook/ASD1 - Algorithmics and data structure 1.jpg'
import efCover from '../imgnotebook/EF - Fundamental electronics .jpg'
import ise1Cover from '../imgnotebook/ISE1 - Introduction to operation systems 1.jpg'
import smCover from '../imgnotebook/SM- Machine Structure .jpg'
import hisCover from '../imgnotebook/HIS -HISTORY.jpg'

export type PublicNotebook = {
  id: string
  name: string
  imageSrc: string
  description?: string
}

export const publicNotebooks: PublicNotebook[] = [
  {
    id: 'alg1',
    name: 'ALG1 - Algebra 1',
    imageSrc: alg1Cover,
    description: 'Algebra fundamentals, examples, and study notes.',
  },
  {
    id: 'am1',
    name: 'AM1 - Mathematical Analysis 1',
    imageSrc: am1Cover,
    description: 'Core concepts from mathematical analysis.',
  },
  {
    id: 'asd1',
    name: 'ASD1 - Algorithmics and Data Structure 1',
    imageSrc: asd1Cover,
    description: 'Algorithms, data structures, and problem-solving notes.',
  },
  {
    id: 'ef',
    name: 'EF - Fundamental Electronics',
    imageSrc: efCover,
    description: 'Fundamental electronics principles and diagrams.',
  },
  {
    id: 'ise1',
    name: 'ISE1 - Introduction to Operating Systems 1',
    imageSrc: ise1Cover,
    description: 'Operating-system concepts and introductory notes.',
  },
  {
    id: 'sm',
    name: 'SM - Machine Structure',
    imageSrc: smCover,
    description: 'Machine structure, architecture, and study resources.',
  },
  {
    id: 'his',
    name: 'HIS - History',
    imageSrc: hisCover,
    description: 'History timelines, themes, and shared references.',
  },
]
