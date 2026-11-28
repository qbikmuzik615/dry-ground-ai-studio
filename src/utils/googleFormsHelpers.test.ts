import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCreateQuestionItemRequest,
  buildFormSetupBatchRequests,
  extractGoogleFormId,
  parseGoogleFormQuestions,
  parseGoogleFormResponses,
} from './googleFormsHelpers';

test('extractGoogleFormId extracts ID from full Google Forms URLs and raw IDs', () => {
  assert.equal(
    extractGoogleFormId('https://docs.google.com/forms/d/1AbC_dEf-123456789/edit?usp=sharing'),
    '1AbC_dEf-123456789'
  );
  assert.equal(
    extractGoogleFormId('https://docs.google.com/forms/d/e/1FAIpQLSeTestFormId/viewform'),
    '1FAIpQLSeTestFormId'
  );
  assert.equal(extractGoogleFormId('  raw_form-id_42  '), 'raw_form-id_42');
  assert.equal(extractGoogleFormId(''), '');
});

test('parseGoogleFormQuestions parses text, paragraph, choice, and scale items accurately', () => {
  const questions = parseGoogleFormQuestions([
    {
      itemId: 'item1',
      title: 'How many meetings did you attend this week?',
      questionItem: {
        question: {
          questionId: 'q1',
          required: true,
          textQuestion: { paragraph: false },
        },
      },
    },
    {
      itemId: 'item2',
      title: 'Which house are you staying in?',
      questionItem: {
        question: {
          questionId: 'q2',
          required: true,
          choiceQuestion: {
            type: 'RADIO',
            options: [{ value: 'Creekside House' }, { value: 'Whitaker House' }],
          },
        },
      },
    },
    {
      itemId: 'item3',
      title: 'Weekly gratitude reflection',
      questionItem: {
        question: {
          questionId: 'q3',
          required: false,
          textQuestion: { paragraph: true },
        },
      },
    },
  ]);

  assert.equal(questions.length, 3);
  assert.equal(questions[0].kindLabel, 'Short Answer');
  assert.equal(questions[0].required, true);
  assert.equal(questions[1].kindLabel, 'Multiple Choice');
  assert.deepEqual(questions[1].options, ['Creekside House', 'Whitaker House']);
  assert.equal(questions[2].kindLabel, 'Paragraph');
  assert.equal(questions[2].required, false);
});

test('parseGoogleFormResponses maps response answers to readable question titles', () => {
  const questions = parseGoogleFormQuestions([
    {
      itemId: 'i1',
      title: 'House Name',
      questionItem: { question: { questionId: 'q_house', textQuestion: { paragraph: false } } },
    },
  ]);

  const responses = parseGoogleFormResponses(
    [
      {
        responseId: 'resp_1',
        createTime: '2026-11-28T10:00:00Z',
        respondentEmail: 'resident@example.com',
        answers: {
          q_house: {
            questionId: 'q_house',
            textAnswers: { answers: [{ value: 'Creekside House' }] },
          },
        },
      },
    ],
    questions
  );

  assert.equal(responses.length, 1);
  assert.equal(responses[0].responseId, 'resp_1');
  assert.equal(responses[0].answers[0].questionTitle, 'House Name');
  assert.deepEqual(responses[0].answers[0].values, ['Creekside House']);
});

test('buildFormSetupBatchRequests builds updateFormInfo and createItem batch payloads cleanly', () => {
  const requests = buildFormSetupBatchRequests('Dry Ground Sunday check-in', [
    { title: 'Sponsor check-in completed?', kind: 'multiple_choice', required: true, options: ['Yes', 'Scheduled'] },
    { title: 'Weekly wins', kind: 'paragraph', required: false },
  ]);

  assert.equal(requests.length, 3);
  assert.deepEqual(requests[0], {
    updateFormInfo: {
      info: { description: 'Dry Ground Sunday check-in' },
      updateMask: 'description',
    },
  });

  const q1 = requests[1] as any;
  assert.equal(q1.createItem.location.index, 0);
  assert.equal(q1.createItem.item.questionItem.question.choiceQuestion.type, 'RADIO');
  assert.deepEqual(q1.createItem.item.questionItem.question.choiceQuestion.options, [
    { value: 'Yes' },
    { value: 'Scheduled' },
  ]);

  const single = buildCreateQuestionItemRequest(
    { title: 'Needs ride?', kind: 'checkboxes', options: [] },
    2
  ) as any;
  assert.equal(single.createItem.location.index, 2);
  assert.equal(single.createItem.item.questionItem.question.choiceQuestion.type, 'CHECKBOX');
  assert.deepEqual(single.createItem.item.questionItem.question.choiceQuestion.options, [
    { value: 'Yes' },
    { value: 'No' },
  ]);
});
