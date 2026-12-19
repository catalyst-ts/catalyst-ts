import { describe, expect, it } from 'vitest'

import { MessageResult, ProcessingStatus } from './message_result.ts'

describe('MessageResult', () => {
  describe('fromError', () => {
    it('should handle standard Error objects', () => {
      const error = new Error('Test error')
      const result = MessageResult.fromError(error)

      expect(result.status).toEqual(ProcessingStatus.Fault)
      expect(result.details?.message).toEqual('Test error')
      expect(result.details?.code).toEqual(undefined)
    })

    it('should handle errors with code property', () => {
      const error = {
        code: 'TEST_ERROR',
        message: 'Test error with code',
      }
      const result = MessageResult.fromError(error)

      expect(result.status).toEqual(ProcessingStatus.Fault)
      expect(result.details?.message).toEqual('Test error with code')
      expect(result.details?.code).toEqual('TEST_ERROR')
    })

    it('should handle errors with errorCode property', () => {
      const error = {
        errorCode: 'ERR_001',
        message: 'Test error with errorCode',
      }
      const result = MessageResult.fromError(error)

      expect(result.status).toEqual(ProcessingStatus.Fault)
      expect(result.details?.message).toEqual('Test error with errorCode')
      expect(result.details?.code).toEqual('ERR_001')
    })

    it('should handle errors with only name property', () => {
      const error = {
        name: 'CustomError',
      }
      const result = MessageResult.fromError(error)

      expect(result.status).toEqual(ProcessingStatus.Fault)
      expect(result.details?.message).toEqual('CustomError')
      expect(result.details?.code).toEqual(undefined)
    })

    it('should handle unknown error types', () => {
      const error = {}
      const result = MessageResult.fromError(error)

      expect(result.status).toEqual(ProcessingStatus.Fault)
      expect(result.details?.message).toEqual('Unknown exception')
      expect(result.details?.code).toEqual(undefined)
    })

    it('should handle null or undefined', () => {
      const result1 = MessageResult.fromError(null)
      const result2 = MessageResult.fromError(undefined)

      expect(result1.status).toEqual(ProcessingStatus.Fault)
      expect(result1.details?.message).toEqual('Unknown exception')
      expect(result2.status).toEqual(ProcessingStatus.Fault)
      expect(result2.details?.message).toEqual('Unknown exception')
    })
    it('takes retryAfter of a thrown value for a Fault only', () => {
      const fault = MessageResult.fromError(Object.assign(new Error('Too many requests'), { retryAfter: 30 }))
      expect(fault).toEqual({
        status: 'Fault',
        details: { code: undefined, message: 'Too many requests' },
        retryAfter: 30,
      })
      const invalid = MessageResult.fromError({ message: 'x', retryAfter: -1 })
      expect(invalid.retryAfter).toBeUndefined()
      const error = MessageResult.fromError({ message: 'x', exceptionType: 'Error', retryAfter: 30 })
      expect(error.retryAfter).toBeUndefined()
    })
  })

  describe('fault', () => {
    it('adds a valid retryAfter only', () => {
      expect(MessageResult.fault({ message: 'busy' }, { retryAfter: 5 })).toEqual({
        status: 'Fault',
        details: { message: 'busy' },
        retryAfter: 5,
      })
      expect(MessageResult.fault({ message: 'busy' }, { retryAfter: Number.NaN })).toEqual({
        status: 'Fault',
        details: { message: 'busy' },
      })
      expect(MessageResult.fault({ message: 'busy' })).toEqual({ status: 'Fault', details: { message: 'busy' } })
    })
  })

  describe('ProcessingStatus', () => {
    it('should have correct status values', () => {
      expect(ProcessingStatus.Success).toEqual('Success')
      expect(ProcessingStatus.Skipped).toEqual('Skipped')
      expect(ProcessingStatus.Fault).toEqual('Fault')
      expect(ProcessingStatus.Error).toEqual('Error')
    })

    it('should create valid message results with different statuses', () => {
      const successResult: MessageResult = {
        status: ProcessingStatus.Success,
      }
      expect(successResult.status).toEqual(ProcessingStatus.Success)

      const skippedResult: MessageResult = {
        status: ProcessingStatus.Skipped,
        details: { message: 'Already processed' },
      }
      expect(skippedResult.status).toEqual(ProcessingStatus.Skipped)
      expect(skippedResult.details?.message).toEqual('Already processed')

      const errorResult: MessageResult = {
        status: ProcessingStatus.Error,
        details: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid data',
        },
      }
      expect(errorResult.status).toEqual(ProcessingStatus.Error)
      expect(errorResult.details?.code).toEqual('VALIDATION_ERROR')
    })
  })
})
