import { assertEquals } from '@std/assert'
import { describe, it } from '@std/testing/bdd'

import { MessageResult, ProcessingStatus } from './message_result.ts'

describe('MessageResult', () => {
  describe('fromError', () => {
    it('should handle standard Error objects', () => {
      const error = new Error('Test error')
      const result = MessageResult.fromError(error)

      assertEquals(result.status, ProcessingStatus.Fault)
      assertEquals(result.details?.message, 'Test error')
      assertEquals(result.details?.code, undefined)
    })

    it('should handle errors with code property', () => {
      const error = {
        code: 'TEST_ERROR',
        message: 'Test error with code',
      }
      const result = MessageResult.fromError(error)

      assertEquals(result.status, ProcessingStatus.Fault)
      assertEquals(result.details?.message, 'Test error with code')
      assertEquals(result.details?.code, 'TEST_ERROR')
    })

    it('should handle errors with errorCode property', () => {
      const error = {
        errorCode: 'ERR_001',
        message: 'Test error with errorCode',
      }
      const result = MessageResult.fromError(error)

      assertEquals(result.status, ProcessingStatus.Fault)
      assertEquals(result.details?.message, 'Test error with errorCode')
      assertEquals(result.details?.code, 'ERR_001')
    })

    it('should handle errors with only name property', () => {
      const error = {
        name: 'CustomError',
      }
      const result = MessageResult.fromError(error)

      assertEquals(result.status, ProcessingStatus.Fault)
      assertEquals(result.details?.message, 'CustomError')
      assertEquals(result.details?.code, undefined)
    })

    it('should handle unknown error types', () => {
      const error = {}
      const result = MessageResult.fromError(error)

      assertEquals(result.status, ProcessingStatus.Fault)
      assertEquals(result.details?.message, 'Unknown exception')
      assertEquals(result.details?.code, undefined)
    })

    it('should handle null or undefined', () => {
      const result1 = MessageResult.fromError(null)
      const result2 = MessageResult.fromError(undefined)

      assertEquals(result1.status, ProcessingStatus.Fault)
      assertEquals(result1.details?.message, 'Unknown exception')
      assertEquals(result2.status, ProcessingStatus.Fault)
      assertEquals(result2.details?.message, 'Unknown exception')
    })
  })

  describe('ProcessingStatus', () => {
    it('should have correct status values', () => {
      assertEquals(ProcessingStatus.Success, 'Success')
      assertEquals(ProcessingStatus.Skipped, 'Skipped')
      assertEquals(ProcessingStatus.Fault, 'Fault')
      assertEquals(ProcessingStatus.Error, 'Error')
    })

    it('should create valid message results with different statuses', () => {
      const successResult: MessageResult = {
        status: ProcessingStatus.Success,
      }
      assertEquals(successResult.status, ProcessingStatus.Success)

      const skippedResult: MessageResult = {
        status: ProcessingStatus.Skipped,
        details: { message: 'Already processed' },
      }
      assertEquals(skippedResult.status, ProcessingStatus.Skipped)
      assertEquals(skippedResult.details?.message, 'Already processed')

      const errorResult: MessageResult = {
        status: ProcessingStatus.Error,
        details: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid data',
        },
      }
      assertEquals(errorResult.status, ProcessingStatus.Error)
      assertEquals(errorResult.details?.code, 'VALIDATION_ERROR')
    })
  })
}) 