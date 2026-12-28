// Les écrans sont chargés à la demande : sur une machine lente, la seconde d'attente par défaut ne suffit pas toujours.
import { configure } from '@testing-library/react'

configure({ asyncUtilTimeout: 8000 })
