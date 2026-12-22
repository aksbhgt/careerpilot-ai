import assert from 'node:assert/strict'
import { test } from 'node:test'
import { resumeDisplayName } from '../src/lib/resumeDisplayName.js'

test('displays the uploaded filename with its original extension', () => {
  assert.equal(resumeDisplayName('Sample_Candidate_Resume.pdf', 'pdf'), 'Sample_Candidate_Resume.pdf')
  assert.equal(resumeDisplayName('Software_Developer_CV.docx', 'docx'), 'Software_Developer_CV.docx')
})

test('uses a type-based fallback for missing or invalid filenames', () => {
  assert.equal(resumeDisplayName(null, 'pdf'), 'PDF resume')
  assert.equal(resumeDisplayName('   ', 'docx'), 'DOCX resume')
  assert.equal(resumeDisplayName('../resume.pdf', 'pdf'), 'PDF resume')
  assert.equal(resumeDisplayName('resume\u0000.pdf', 'pdf'), 'PDF resume')
})
