import { useState, useRef, useEffect } from 'react'
import { Button } from './components/ui/button'
import { Input } from './components/ui/input'
import { ScrollArea } from './components/ui/scroll-area'
import { Buildings, PaperPlaneTilt, Sparkle, Copy, Trash, Robot, Clock, Star, Waveform, CaretRight } from '@phosphor-icons/react'
import { motion, AnimatePresence } from 'framer-motion'

interface Message {
  id: string
  content: string
  role: 'user' | 'assistant'
  timestamp: number
}

// Simplified localStorage hook
function useLocalStorage<T>(key: string, defaultValue: T) {
  const [value, setValue] = useState<T>(() => {
    try {
      const item = window.localStorage.getItem(key)
      return item ? JSON.parse(item) : defaultValue
    } catch {
      return defaultValue
    }
  })

  const setStoredValue = (newValue: T | ((prev: T) => T)) => {
    try {
      const valueToStore = newValue instanceof Function ? newValue(value) : newValue
      setValue(valueToStore)
      window.localStorage.setItem(key, JSON.stringify(valueToStore))
    } catch (error) {
      console.error(`Error setting localStorage key "${key}":`, error)
    }
  }

  const deleteStoredValue = () => {
    try {
      window.localStorage.removeItem(key)
      setValue(defaultValue)
    } catch (error) {
      console.error(`Error deleting localStorage key "${key}":`, error)
    }
  }

  return [value, setStoredValue, deleteStoredValue] as const
}

// Format message content with bold text
const formatMessageContent = (content: string) => {
  const parts = content.split(/(\*\*[^*]+\*\*)/g)
  
  return parts.map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      const boldText = part.slice(2, -2)
      return (
        <strong key={index} className="font-semibold">
          {boldText}
        </strong>
      )
    }
    return part.split('\n').map((line, lineIndex) => (
      <span key={`${index}-${lineIndex}`}>
        {line}
        {lineIndex < part.split('\n').length - 1 && <br />}
      </span>
    ))
  })
}

// Quick action suggestions
const quickActions = [
  { 
    icon: Waveform, 
    question: '¿Cuál es la clave wifi?', 
    category: 'Conexión',
    color: 'text-blue-500'
  },
  { 
    icon: Clock, 
    question: '¿Cuáles son los horarios de desayunos, comidas y cenas?', 
    category: 'Horarios',
    color: 'text-orange-500'
  },
  { 
    icon: CaretRight, 
    question: 'Necesito la guía de transporte público', 
    category: 'Transporte',
    color: 'text-green-500'
  },
  { 
    icon: Star, 
    question: 'Restaurantes recomendados cercanos', 
    category: 'Recomendaciones',
    color: 'text-purple-500'
  }
]

function App() {
  const [messages, setMessages, deleteMessages] = useLocalStorage<Message[]>('chat-messages', [])
  const [inputValue, setInputValue] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null)
  const [showClearModal, setShowClearModal] = useState(false)
  
  const scrollAreaRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  // Auto-scroll to bottom when new messages arrive
  useEffect(() => {
    if (scrollAreaRef.current) {
      const scrollContainer = scrollAreaRef.current.querySelector('[data-radix-scroll-area-viewport]')
      if (scrollContainer) {
        scrollContainer.scrollTop = scrollContainer.scrollHeight
      }
    }
  }, [messages, isLoading])

  // Focus input on mount
  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  const sendMessageToAI = async (messageContent: string, currentMessages: Message[]) => {
    if (!messageContent.trim() || isLoading) return

    setIsLoading(true)

    try {
      const conversationHistory = (currentMessages || []).slice(-10)
      
      const payload = {
        message: messageContent.trim(),
        role: 'user',
        timestamp: Date.now(),
        sessionId: 'hotel-chat-session',
        conversationHistory: conversationHistory.map(msg => ({
          role: msg.role,
          content: msg.content,
          timestamp: msg.timestamp
        }))
      }

      const response = await fetch('https://n8n-n8n.ua4qkv.easypanel.host/webhook/8cc93673-7b91-4992-aca5-834c8e66890a', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload)
      })

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`)
      }

      const responseText = await response.text()
      
      let assistantContent = ''
      
      try {
        const lines = responseText.trim().split('\n')
        
        for (const line of lines) {
          if (line.trim()) {
            try {
              const jsonData = JSON.parse(line)
              if (jsonData.content) {
                assistantContent += jsonData.content
              }
            } catch (parseError) {
              console.warn('Failed to parse JSON line:', line, parseError)
            }
          }
        }
      } catch (error) {
        console.warn('Failed to parse streaming response, using fallback:', error)
        assistantContent = responseText
      }

      if (assistantContent.trim()) {
        const assistantMessage: Message = {
          id: (Date.now() + 1).toString(),
          content: assistantContent.trim(),
          role: 'assistant',
          timestamp: Date.now()
        }
        
        setMessages([...currentMessages, assistantMessage])
      }
    } catch (error) {
      console.error('Error sending message to AI:', error)
      
      const errorMessage: Message = {
        id: (Date.now() + 1).toString(),
        content: 'Lo siento, ha ocurrido un error al procesar tu consulta. Por favor, intenta nuevamente.',
        role: 'assistant',
        timestamp: Date.now()
      }
      
      setMessages([...currentMessages, errorMessage])
    } finally {
      setIsLoading(false)
    }
  }

  const handleSendMessage = async () => {
    if (!inputValue.trim() || isLoading) return

    const userMessage: Message = {
      id: Date.now().toString(),
      content: inputValue.trim(),
      role: 'user',
      timestamp: Date.now()
    }

    const updatedMessages = [...(messages || []), userMessage]
    setMessages(updatedMessages)
    const messageToSend = inputValue.trim()
    setInputValue('')

    await sendMessageToAI(messageToSend, updatedMessages)
  }

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSendMessage()
    }
  }

  const copyToClipboard = async (text: string, messageId: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedMessageId(messageId)
      setTimeout(() => setCopiedMessageId(null), 2000)
    } catch (error) {
      console.error('Error copying to clipboard:', error)
    }
  }

  const handleClearClick = () => {
    setShowClearModal(true)
  }

  const confirmClear = () => {
    deleteMessages()
    setShowClearModal(false)
  }

  const handleQuickAction = async (question: string) => {
    setInputValue(question)
    
    setTimeout(async () => {
      const userMessage: Message = {
        id: Date.now().toString(),
        content: question,
        role: 'user',
        timestamp: Date.now()
      }
      
      const updatedMessages = [...(messages || []), userMessage]
      setMessages(updatedMessages)
      setInputValue('')
      
      await sendMessageToAI(question, updatedMessages)
    }, 300)
  }

  return (
    <div className="flex flex-col h-screen bg-gradient-to-br from-slate-50 to-white">
      {/* Header */}
      <motion.header 
        className="flex items-center justify-between px-6 py-4 border-b shadow-sm bg-white/80 backdrop-blur-sm border-gray-200/50"
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6 }}
      >
        <div className="flex items-center gap-2 sm:gap-3">
          <div className="flex items-center justify-center w-8 h-8 shadow-lg sm:w-10 sm:h-10 bg-gradient-to-br from-blue-500 to-blue-600 rounded-xl sm:rounded-2xl">
            <Buildings size={18} className="text-white sm:hidden" weight="fill" />
            <Buildings size={20} className="hidden text-white sm:block" weight="fill" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-gray-900 sm:text-xl">
              Asistente HOTEL
            </h1>
            <p className="text-xs font-medium text-gray-600 sm:text-sm">demo</p>
          </div>
        </div>
        
        <div className="flex items-center">
          {(messages || []).length > 0 && (
            <Button
              variant="ghost"
              size="icon"
              onClick={handleClearClick}
              className="w-8 h-8 text-gray-500 hover:text-red-500 sm:w-9 sm:h-9"
            >
              <Trash size={14} className="sm:hidden" />
              <Trash size={16} className="hidden sm:block" />
            </Button>
          )}
        </div>
      </motion.header>

      {/* Chat Area */}
      <div className="flex-1 overflow-hidden">
        <ScrollArea ref={scrollAreaRef} className="h-full">
          <div className="max-w-4xl px-3 py-4 mx-auto sm:px-4 sm:py-6 pb-28 sm:pb-32">
            {(messages || []).length === 0 ? (
              <motion.div 
                className="flex flex-col items-center justify-center min-h-[60vh] space-y-6"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6 }}
              >
                {/* Welcome Message */}
                <div className="flex items-start w-full max-w-2xl gap-2 sm:gap-3">
                  <div className="flex items-center justify-center w-8 h-8 shadow-lg sm:w-10 sm:h-10 bg-gradient-to-br from-blue-500 to-blue-600 rounded-xl sm:rounded-2xl shrink-0">
                    <Robot size={18} className="text-white sm:hidden" weight="fill" />
                    <Robot size={20} className="hidden text-white sm:block" weight="fill" />
                  </div>
                  <div className="flex-1 px-4 py-3 border rounded-bl-lg shadow-xl bg-white/70 backdrop-blur-sm rounded-2xl sm:rounded-3xl sm:rounded-bl-xl sm:px-5 sm:py-4 border-gray-200/50">
                    <div className="flex items-center gap-1.5 mb-2 sm:mb-3">
                      <div className="w-2 h-2 sm:w-2.5 sm:h-2.5 bg-emerald-500 rounded-full animate-pulse shadow-sm" />
                      <span className="text-xs font-semibold text-gray-600 sm:text-sm">Asistente IA</span>
                    </div>
                    <p className="text-sm leading-relaxed text-gray-800 sm:text-base">
                      ¡Hola! 👋 Soy tu asistente digital disponible 24/7. Puedo ayudarte con información del hotel, recomendaciones locales y cualquier consulta que tengas.
                    </p>
                    <div className="flex items-center gap-1.5 sm:gap-2 mt-3 pt-2 sm:pt-3 border-t border-gray-200/50">
                      <Sparkle size={14} className="text-blue-500 sm:hidden" weight="fill" />
                      <Sparkle size={16} className="hidden text-blue-500 sm:block" weight="fill" />
                      <span className="text-xs font-medium text-gray-600 sm:text-sm">Respuestas inteligentes y personalizadas</span>
                    </div>
                  </div>
                </div>

                {/* Quick Actions */}
                <div className="w-full max-w-2xl space-y-6">
                  <div className="flex items-center gap-2 sm:gap-3">
                    <Sparkle size={16} className="text-blue-500 sm:hidden" weight="fill" />
                    <Sparkle size={18} className="hidden text-blue-500 sm:block" weight="fill" />
                    <h3 className="text-base font-bold text-gray-800 sm:text-lg">Acciones rápidas</h3>
                  </div>
                  
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 sm:gap-3">
                    {quickActions.map(({ icon: Icon, question, category, color }, index) => (
                      <motion.button
                        key={question}
                        onClick={() => handleQuickAction(question)}
                        className="p-5 text-left transition-all duration-300 border bg-white/70 backdrop-blur-sm rounded-2xl border-gray-200/50 hover:border-blue-300/50 hover:shadow-lg group"
                        initial={{ opacity: 0, y: 15 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: 0.1 * index }}
                        whileHover={{ scale: 1.02, y: -2 }}
                        whileTap={{ scale: 0.98 }}
                      >
                        <div className="flex items-start gap-2 sm:gap-3">
                          <div className={`p-2 sm:p-2.5 rounded-lg sm:rounded-xl bg-gradient-to-br from-gray-50 to-gray-100/50 ${color} group-hover:scale-110 transition-transform duration-200`}>
                            <Icon size={16} className="sm:hidden" weight="duotone" />
                            <Icon size={18} className="hidden sm:block" weight="duotone" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="mb-1 text-xs font-semibold tracking-wide text-gray-500 uppercase sm:mb-2">
                              {category}
                            </div>
                            <div className="text-xs font-semibold leading-snug text-gray-800 sm:text-sm">
                              {question}
                            </div>
                          </div>
                          <CaretRight size={14} className="mt-1 text-gray-400 transition-all duration-200 group-hover:text-blue-500 group-hover:translate-x-1 sm:hidden" />
                          <CaretRight size={16} className="hidden mt-1 text-gray-400 transition-all duration-200 group-hover:text-blue-500 group-hover:translate-x-1 sm:block" />
                        </div>
                      </motion.button>
                    ))}
                  </div>
                </div>
              </motion.div>
            ) : (
              <div className="space-y-6">
                <AnimatePresence>
                  {(messages || []).map((message) => (
                    <motion.div
                      key={message.id}
                      initial={{ opacity: 0, y: 20, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{ duration: 0.4, ease: [0.23, 1, 0.32, 1] }}
                      className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
                    >
                      <div className={`flex items-start gap-2 sm:gap-3 max-w-[95%] sm:max-w-[92%] ${message.role === 'user' ? 'flex-row-reverse' : ''}`}>
                        <div className={`flex items-center justify-center w-7 h-7 sm:w-8 sm:h-8 rounded-xl sm:rounded-2xl shadow-sm shrink-0 ${
                          message.role === 'user' 
                            ? 'bg-gradient-to-br from-blue-500 to-blue-600 text-white' 
                            : 'bg-gradient-to-br from-gray-100 to-gray-200 text-gray-700'
                        }`}>
                          {message.role === 'user' ? (
                            <span className="text-xs font-bold sm:text-sm">U</span>
                          ) : (
                            <Robot size={14} className="sm:hidden" weight="fill" />
                          )}
                          {message.role === 'assistant' && (
                            <Robot size={16} className="hidden sm:block" weight="fill" />
                          )}
                        </div>
                        <div className="flex flex-col flex-1">
                          <div className={`px-3 py-3 sm:px-4 sm:py-4 rounded-2xl sm:rounded-3xl shadow-sm border ${
                            message.role === 'user'
                              ? 'bg-gradient-to-br from-blue-500 to-blue-600 text-white border-blue-400/50 rounded-br-lg sm:rounded-br-xl'
                              : 'bg-white/70 backdrop-blur-sm border-gray-200/50 rounded-bl-lg sm:rounded-bl-xl'
                          }`}>
                            <div className="text-sm leading-relaxed sm:text-base">
                              {formatMessageContent(message.content)}
                            </div>
                          </div>
                          {message.role === 'assistant' && (
                            <button
                              onClick={() => copyToClipboard(message.content, message.id)}
                              className="self-start mt-2 p-1.5 sm:p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-100/50 rounded-md sm:rounded-lg transition-all duration-200 ml-1"
                            >
                              {copiedMessageId === message.id ? (
                                <span className="text-xs font-medium sm:text-sm text-emerald-600">Copiado!</span>
                              ) : (
                                <Copy size={12} className="sm:hidden" />
                              )}
                              {copiedMessageId !== message.id && (
                                <Copy size={14} className="hidden sm:block" />
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    </motion.div>
                  ))}
                </AnimatePresence>

                {/* Loading Indicator */}
                <AnimatePresence>
                  {isLoading && (
                    <motion.div 
                      initial={{ opacity: 0, y: 20, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -10, scale: 0.98 }}
                      transition={{ duration: 0.4, ease: [0.23, 1, 0.32, 1] }}
                      className="flex justify-start"
                    >
                      <div className="flex items-start gap-4">
                        <div className="flex items-center justify-center w-10 h-10 shadow-sm bg-gradient-to-br from-gray-100 to-gray-200 rounded-2xl">
                          <motion.div
                            animate={{ rotate: 360 }}
                            transition={{ duration: 2, repeat: Infinity, ease: "linear" }}
                          >
                            <Sparkle size={16} className="text-gray-600" weight="fill" />
                          </motion.div>
                        </div>
                        <div className="px-5 py-4 border shadow-sm bg-white/70 backdrop-blur-sm border-gray-200/50 rounded-3xl rounded-bl-xl">
                          <div className="flex items-center gap-3">
                            <span className="text-base font-medium text-gray-600">Escribiendo</span>
                            <div className="flex gap-1.5">
                              {[0, 1, 2].map((i) => (
                                <motion.div
                                  key={i}
                                  className="w-2.5 h-2.5 bg-gradient-to-r from-blue-400 to-blue-500 rounded-full"
                                  animate={{ scale: [1, 1.3, 1], opacity: [0.6, 1, 0.6] }}
                                  transition={{
                                    duration: 1.2,
                                    repeat: Infinity,
                                    delay: i * 0.25,
                                    ease: [0.23, 1, 0.32, 1]
                                  }}
                                />
                              ))}
                            </div>
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}
          </div>
        </ScrollArea>
      </div>

      {/* Input Area - Floating Design */}
      <div className="relative">
        <motion.div 
          className="absolute bottom-4 left-4 right-4 sm:bottom-6 sm:left-6 sm:right-6"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.2 }}
        >
          <div className="max-w-4xl mx-auto">
            <div className="flex items-center gap-3 px-4 py-3 transition-all duration-300 bg-white border shadow-2xl sm:px-5 sm:py-4 backdrop-blur-xl rounded-2xl sm:rounded-3xl border-gray-200/30 hover:shadow-3xl focus-within:shadow-3xl focus-within:border-blue-300/50">
              <Input
                ref={inputRef}
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={handleKeyPress}
                placeholder="Escribe tu consulta..."
                className="flex-1 text-sm bg-white border-0 shadow-none focus-visible:ring-0 sm:text-base placeholder:text-gray-500/70"
                disabled={isLoading}
              />
              <Button
                onClick={handleSendMessage}
                disabled={isLoading || !inputValue.trim()}
                size="icon"
                className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl transition-all duration-300 shadow-lg ${
                  inputValue.trim() && !isLoading
                    ? 'bg-gradient-to-br from-blue-500 to-blue-600 hover:from-blue-600 hover:to-blue-700 text-white hover:shadow-xl'
                    : 'bg-white text-gray-400 cursor-not-allowed shadow-sm'
                }`}
              >
                <motion.div
                  animate={isLoading ? { rotate: 360 } : {}}
                  transition={{ duration: 1, repeat: isLoading ? Infinity : 0, ease: "linear" }}
                >
                  {isLoading ? (
                    <div className="w-4 h-4 border-2 border-current rounded-full sm:w-5 sm:h-5 border-t-transparent animate-spin" />
                  ) : (
                    <>
                      <PaperPlaneTilt size={16} className="sm:hidden" weight="fill" />
                      <PaperPlaneTilt size={18} className="hidden sm:block" weight="fill" />
                    </>
                  )}
                </motion.div>
              </Button>
            </div>
          </div>
        </motion.div>
        
        {/* Spacer to prevent overlap */}
        <div className="h-20 sm:h-24"></div>
      </div>

      {/* Clear Chat Modal */}
      <AnimatePresence>
        {showClearModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm"
            onClick={() => setShowClearModal(false)}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 20 }}
              transition={{ duration: 0.3, ease: [0.23, 1, 0.32, 1] }}
              className="w-full max-w-md p-4 mx-3 border shadow-2xl bg-white/90 backdrop-blur-xl rounded-2xl sm:rounded-3xl sm:p-6 sm:mx-6 border-gray-200/50"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-center w-12 h-12 mx-auto mb-4 sm:w-14 sm:h-14 bg-gradient-to-br from-red-100 to-red-200 rounded-xl sm:rounded-2xl sm:mb-6">
                <Trash size={20} className="text-red-600 sm:hidden" weight="fill" />
                <Trash size={22} className="hidden text-red-600 sm:block" weight="fill" />
              </div>
              <h3 className="mb-2 text-lg font-bold text-center text-gray-900 sm:text-xl sm:mb-3">Limpiar conversación</h3>
              <p className="mb-6 text-sm leading-relaxed text-center text-gray-600 sm:text-base sm:mb-8">
                ¿Estás seguro de que deseas eliminar todos los mensajes? Esta acción no se puede deshacer.
              </p>
              <div className="flex gap-4">
                <Button
                  variant="outline"
                  onClick={() => setShowClearModal(false)}
                  className="flex-1 h-12 font-semibold border-2 rounded-2xl hover:bg-gray-50"
                >
                  Cancelar
                </Button>
                <Button
                  onClick={confirmClear}
                  className="flex-1 h-12 font-semibold text-white transition-all duration-300 shadow-lg bg-gradient-to-br from-red-500 to-red-600 hover:from-red-600 hover:to-red-700 rounded-2xl hover:shadow-xl"
                >
                  Eliminar
                </Button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

export default App