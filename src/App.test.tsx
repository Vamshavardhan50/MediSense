import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import App from './App';
import * as authMock from 'firebase/auth';
import * as firestoreMock from 'firebase/firestore';

// Mock Firebase
vi.mock('./firebase', () => ({
  auth: {},
  db: {},
  signIn: vi.fn(),
  logOut: vi.fn(),
  handleFirestoreError: vi.fn(),
  OperationType: {
    CREATE: 'create',
    UPDATE: 'update',
    DELETE: 'delete',
    LIST: 'list',
    GET: 'get',
    WRITE: 'write',
  }
}));

vi.mock('firebase/auth', () => ({
  onAuthStateChanged: vi.fn((auth, cb) => {
    // Simulate logged out state initially
    cb(null);
    return () => {};
  }),
}));

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(),
  onSnapshot: vi.fn(() => () => {}),
  doc: vi.fn(),
  setDoc: vi.fn(),
  getDoc: vi.fn(() => Promise.resolve({ exists: () => true, data: () => ({}) })),
  query: vi.fn(),
  where: vi.fn(),
}));

describe('App Component', () => {
  it('renders login screen when not authenticated', async () => {
    render(<App />);
    expect(await screen.findByText(/MediSense AI/i)).toBeInTheDocument();
    expect(await screen.findByText(/Sign in with Google/i)).toBeInTheDocument();
  });

  it('renders dashboard when authenticated', async () => {
    vi.mocked(authMock.onAuthStateChanged).mockImplementationOnce((auth, cb) => {
      cb({ uid: '123', email: 'test@test.com' } as any);
      return () => {};
    });
    
    render(<App />);
    expect(await screen.findByText(/Family Health Dashboard/i)).toBeInTheDocument();
    expect(await screen.findByText(/Medical Disclaimer/i)).toBeInTheDocument();
  });

  it('switches tabs correctly', async () => {
    vi.mocked(authMock.onAuthStateChanged).mockImplementationOnce((auth, cb) => {
      cb({ uid: '123', email: 'test@test.com' } as any);
      return () => {};
    });
    
    render(<App />);
    expect(await screen.findByText(/Family Health Dashboard/i)).toBeInTheDocument();
    
    // Switch to Medications tab
    fireEvent.click(screen.getByText('Medications'));
    expect(await screen.findByText(/Medications Hub/i)).toBeInTheDocument();
    
    // Switch to Emergency tab
    fireEvent.click(screen.getByText('Emergency SOS'));
    expect(await screen.findByText(/Emergency Center/i)).toBeInTheDocument();
  });

  it('can add a new family member', async () => {
    vi.mocked(authMock.onAuthStateChanged).mockImplementationOnce((auth, cb) => {
      cb({ uid: '123', email: 'test@test.com' } as any);
      return () => {};
    });
    
    render(<App />);
    expect(await screen.findByText(/Family Health Dashboard/i)).toBeInTheDocument();
    
    const addButton = screen.getByText('Add Member');
    fireEvent.click(addButton);
    
    // Wait for the new profile to be created and selected
    await waitFor(() => {
      expect(screen.getByDisplayValue(/Family Member/i)).toBeInTheDocument();
    });
  });

  it('can update profile information', async () => {
    vi.mocked(authMock.onAuthStateChanged).mockImplementationOnce((auth, cb) => {
      cb({ uid: '123', email: 'test@test.com' } as any);
      return () => {};
    });
    
    render(<App />);
    expect(await screen.findByText(/Family Health Dashboard/i)).toBeInTheDocument();
    
    // Find the name input
    const nameInput = await screen.findByDisplayValue('New Patient');
    fireEvent.change(nameInput, { target: { value: 'Jane Doe' } });
    
    // Check if the value is updated
    expect(screen.getByDisplayValue('Jane Doe')).toBeInTheDocument();
    
    // Check if setDoc was called
    await waitFor(() => {
      expect(firestoreMock.setDoc).toHaveBeenCalled();
    });
  });

  it('can sign out', async () => {
    vi.mocked(authMock.onAuthStateChanged).mockImplementationOnce((auth, cb) => {
      cb({ uid: '123', email: 'test@test.com' } as any);
      return () => {};
    });
    
    render(<App />);
    expect(await screen.findByText(/Family Health Dashboard/i)).toBeInTheDocument();
    
    // Find and click the sign out button
    const signOutButton = screen.getByText('Sign Out');
    fireEvent.click(signOutButton);
    
    // Check if logOut was called
    const { logOut } = await import('./firebase');
    await waitFor(() => {
      expect(logOut).toHaveBeenCalled();
    });
  });

  it('can toggle mobile menu', async () => {
    vi.mocked(authMock.onAuthStateChanged).mockImplementationOnce((auth, cb) => {
      cb({ uid: '123', email: 'test@test.com' } as any);
      return () => {};
    });
    
    render(<App />);
    expect(await screen.findByText(/Family Health Dashboard/i)).toBeInTheDocument();
    
    // Find the mobile menu button
    const menuButton = screen.getByLabelText('Open mobile menu');
    
    // Initially the sidebar should not have the translate-x-0 class on mobile
    const sidebar = screen.getByRole('navigation');
    expect(sidebar).toHaveClass('-translate-x-full');
    
    // Click the menu button
    fireEvent.click(menuButton);
    
    // Now it should have translate-x-0
    expect(sidebar).toHaveClass('translate-x-0');
    
    // Find the close button and click it
    const closeButton = screen.getByLabelText('Close mobile menu');
    fireEvent.click(closeButton);
    
    // It should be hidden again
    expect(sidebar).toHaveClass('-translate-x-full');
  });

  it('handles firestore errors when updating profile', async () => {
    vi.mocked(authMock.onAuthStateChanged).mockImplementationOnce((auth, cb) => {
      cb({ uid: '123', email: 'test@test.com' } as any);
      return () => {};
    });
    
    // Make setDoc throw an error
    vi.mocked(firestoreMock.setDoc).mockRejectedValueOnce(new Error('Permission denied'));
    
    render(<App />);
    expect(await screen.findByText(/Family Health Dashboard/i)).toBeInTheDocument();
    
    // Find the name input
    const nameInput = await screen.findByDisplayValue('New Patient');
    fireEvent.change(nameInput, { target: { value: 'Jane Doe' } });
    
    // Check if handleFirestoreError was called
    const { handleFirestoreError } = await import('./firebase');
    await waitFor(() => {
      expect(handleFirestoreError).toHaveBeenCalled();
    });
  });

  it('can analyze a prescription', async () => {
    vi.mocked(authMock.onAuthStateChanged).mockImplementationOnce((auth, cb) => {
      cb({ uid: '123', email: 'test@test.com' } as any);
      return () => {};
    });
    
    // Mock fetch
    global.fetch = vi.fn(() =>
      Promise.resolve({
        json: () => Promise.resolve({ medications: [{ name: 'Aspirin', instructions: 'Take 1 daily' }] }),
      })
    ) as any;
    
    render(<App />);
    expect(await screen.findByText(/Family Health Dashboard/i)).toBeInTheDocument();
    
    // Switch to Medications tab
    fireEvent.click(screen.getByText('Medications'));
    expect(await screen.findByText(/Medications Hub/i)).toBeInTheDocument();
    
    // Find the upload file input
    const fileInput = screen.getByLabelText(/Upload File/i);
    
    // Create a mock file
    const file = new File(['dummy content'], 'prescription.png', { type: 'image/png' });
    
    // Trigger file upload
    fireEvent.change(fileInput, { target: { files: [file] } });
    
    // Wait for the analyze button to appear
    const analyzeButton = await screen.findByText('Analyze Prescription');
    fireEvent.click(analyzeButton);
    
    // Wait for the result to appear
    expect(await screen.findByText(/Extracted Data/i)).toBeInTheDocument();
    expect(screen.getByText(/Aspirin/i)).toBeInTheDocument();
    
    // Click Add to Profile
    const addButton = screen.getByText('Add to Profile');
    
    // Mock window.alert
    const alertMock = vi.spyOn(window, 'alert').mockImplementation(() => {});
    
    fireEvent.click(addButton);
    
    // Check if alert was called
    expect(alertMock).toHaveBeenCalledWith('Added to profile!');
    
    alertMock.mockRestore();
  });

  it('can identify a pill', async () => {
    vi.mocked(authMock.onAuthStateChanged).mockImplementationOnce((auth, cb) => {
      cb({ uid: '123', email: 'test@test.com' } as any);
      return () => {};
    });
    
    // Mock fetch
    global.fetch = vi.fn(() =>
      Promise.resolve({
        json: () => Promise.resolve({ name: 'Ibuprofen', confidence: '99%', details: 'Pain reliever' }),
      })
    ) as any;
    
    render(<App />);
    expect(await screen.findByText(/Family Health Dashboard/i)).toBeInTheDocument();
    
    // Switch to Medications tab
    fireEvent.click(screen.getByText('Medications'));
    expect(await screen.findByText(/Medications Hub/i)).toBeInTheDocument();
    
    // Find the upload pill photo input
    const fileInput = screen.getByLabelText(/Upload Pill Photo/i);
    
    // Create a mock file
    const file = new File(['dummy content'], 'pill.png', { type: 'image/png' });
    
    // Trigger file upload
    fireEvent.change(fileInput, { target: { files: [file] } });
    
    // Wait for the result to appear
    expect(await screen.findByText(/Identification Result/i)).toBeInTheDocument();
    expect(screen.getByText(/Ibuprofen/i)).toBeInTheDocument();
    expect(screen.getByText(/99%/i)).toBeInTheDocument();
    expect(screen.getByText(/Pain reliever/i)).toBeInTheDocument();
  });

  it('can check drug interactions', async () => {
    vi.mocked(authMock.onAuthStateChanged).mockImplementationOnce((auth, cb) => {
      cb({ uid: '123', email: 'test@test.com' } as any);
      return () => {};
    });
    
    // Mock fetch
    global.fetch = vi.fn(() =>
      Promise.resolve({
        json: () => Promise.resolve({ overall_risk: 'HIGH', interactions: [{ drug_1: 'Aspirin', drug_2: 'Ibuprofen', risk: 'Increased risk of bleeding' }] }),
      })
    ) as any;
    
    render(<App />);
    expect(await screen.findByText(/Family Health Dashboard/i)).toBeInTheDocument();
    
    // Switch to Medications tab
    fireEvent.click(screen.getByText('Medications'));
    expect(await screen.findByText(/Medications Hub/i)).toBeInTheDocument();
    
    // Find the Check Interactions button
    const checkButton = screen.getByText('Check Interactions');
    fireEvent.click(checkButton);
    
    // Wait for the result to appear
    expect(await screen.findByText(/Risk: HIGH/i)).toBeInTheDocument();
    expect(screen.getByText(/Aspirin \+ Ibuprofen/i)).toBeInTheDocument();
    expect(screen.getByText(/Increased risk of bleeding/i)).toBeInTheDocument();
  });

  it('can generate a schedule', async () => {
    vi.mocked(authMock.onAuthStateChanged).mockImplementationOnce((auth, cb) => {
      cb({ uid: '123', email: 'test@test.com' } as any);
      return () => {};
    });
    
    // Mock fetch
    global.fetch = vi.fn(() =>
      Promise.resolve({
        json: () => Promise.resolve({ schedule: [{ time_of_day: 'Morning', time: '08:00 AM', medications: [{ name: 'Aspirin', instructions: 'Take 1 daily' }] }] }),
      })
    ) as any;
    
    render(<App />);
    expect(await screen.findByText(/Family Health Dashboard/i)).toBeInTheDocument();
    
    // Switch to Medications tab
    fireEvent.click(screen.getByText('Medications'));
    expect(await screen.findByText(/Medications Hub/i)).toBeInTheDocument();
    
    // Find the Generate Schedule button
    const generateButton = screen.getByText('Generate Schedule');
    fireEvent.click(generateButton);
    
    // Wait for the result to appear
    expect(await screen.findByText(/Morning \(08:00 AM\)/i)).toBeInTheDocument();
    expect(screen.getByText(/• Aspirin: Take 1 daily/i)).toBeInTheDocument();
  });

  it('can predict refills', async () => {
    vi.mocked(authMock.onAuthStateChanged).mockImplementationOnce((auth, cb) => {
      cb({ uid: '123', email: 'test@test.com' } as any);
      return () => {};
    });
    
    // Mock fetch
    global.fetch = vi.fn(() =>
      Promise.resolve({
        json: () => Promise.resolve({ refills: [{ medication: 'Aspirin', estimated_refill_date: '2023-12-01', days_remaining: 5, urgency: 'HIGH' }], summary: 'You need to refill Aspirin soon.' }),
      })
    ) as any;
    
    render(<App />);
    expect(await screen.findByText(/Family Health Dashboard/i)).toBeInTheDocument();
    
    // Switch to Medications tab
    fireEvent.click(screen.getByText('Medications'));
    expect(await screen.findByText(/Medications Hub/i)).toBeInTheDocument();
    
    // Find the Predict Refills button
    const predictButton = screen.getByText('Predict Refills');
    fireEvent.click(predictButton);
    
    // Wait for the result to appear
    expect(await screen.findByText(/Estimated Date: 2023-12-01/i)).toBeInTheDocument();
    expect(screen.getByText(/5 days remaining/i)).toBeInTheDocument();
    expect(screen.getByText(/You need to refill Aspirin soon./i)).toBeInTheDocument();
  });

  it('can use the emergency center', async () => {
    vi.mocked(authMock.onAuthStateChanged).mockImplementationOnce((auth, cb) => {
      cb({ uid: '123', email: 'test@test.com' } as any);
      return () => {};
    });
    
    render(<App />);
    expect(await screen.findByText(/Family Health Dashboard/i)).toBeInTheDocument();
    
    // Switch to Emergency tab
    fireEvent.click(screen.getByText('Emergency SOS'));
    expect(await screen.findByText(/Emergency Center/i)).toBeInTheDocument();
    
    // Check for Medical ID
    expect(screen.getByText(/Medical ID/i)).toBeInTheDocument();
    
    // Check for Conditions
    expect(screen.getByText(/Conditions/i)).toBeInTheDocument();
    
    // Check for Allergies
    expect(screen.getByText(/Allergies/i)).toBeInTheDocument();
    
    // Check for Emergency Contact
    expect(screen.getByText(/Emergency Contact/i)).toBeInTheDocument();
  });

  it('can toggle the voice assistant', async () => {
    vi.mocked(authMock.onAuthStateChanged).mockImplementationOnce((auth, cb) => {
      cb({ uid: '123', email: 'test@test.com' } as any);
      return () => {};
    });
    
    render(<App />);
    expect(await screen.findByText(/Family Health Dashboard/i)).toBeInTheDocument();
    
    // Switch to Tools tab
    fireEvent.click(screen.getByText('Tools'));
    expect(await screen.findByText(/Medical Tools/i)).toBeInTheDocument();
    
    // Find the voice assistant button (it's the only button in the Voice Medical History card that toggles listening)
    // We can find it by looking for the text "Speak your medical history" and finding the button next to it
    const speakText = screen.getByText(/Speak your medical history/i);
    const micButton = speakText.nextElementSibling as HTMLButtonElement;
    expect(micButton).toBeInTheDocument();
    
    // Click the button
    fireEvent.click(micButton);
    
    // The button should still be there
    expect(micButton).toBeInTheDocument();
  });

  it('can translate medical text', async () => {
    vi.mocked(authMock.onAuthStateChanged).mockImplementationOnce((auth, cb) => {
      cb({ uid: '123', email: 'test@test.com' } as any);
      return () => {};
    });
    
    // Mock fetch
    global.fetch = vi.fn(() =>
      Promise.resolve({
        json: () => Promise.resolve({ translated_text: 'Tome una pastilla diaria', language: 'Spanish' }),
      })
    ) as any;
    
    render(<App />);
    expect(await screen.findByText(/Family Health Dashboard/i)).toBeInTheDocument();
    
    // Switch to Tools tab
    fireEvent.click(screen.getByText('Tools'));
    expect(await screen.findByText(/Medical Tools/i)).toBeInTheDocument();
    
    // Enter text to translate
    const textArea = screen.getByPlaceholderText(/Enter medical text to translate/i);
    fireEvent.change(textArea, { target: { value: 'Take one pill daily' } });
    
    // Find the Translate button
    const translateButton = screen.getByText('Translate');
    fireEvent.click(translateButton);
    
    // Wait for the result to appear
    expect(await screen.findByText(/Tome una pastilla diaria/i)).toBeInTheDocument();
    expect(screen.getByText(/Spanish/i, { selector: 'p.text-blue-400' })).toBeInTheDocument();
  });

  it('can translate a lab report', async () => {
    vi.mocked(authMock.onAuthStateChanged).mockImplementationOnce((auth, cb) => {
      cb({ uid: '123', email: 'test@test.com' } as any);
      return () => {};
    });
    
    // Mock fetch
    global.fetch = vi.fn(() =>
      Promise.resolve({
        json: () => Promise.resolve({
          results: [
            { test_name: 'Hemoglobin', value: '14.5', status: 'NORMAL', explanation: 'Your hemoglobin is normal.' },
            { test_name: 'Cholesterol', value: '250', status: 'HIGH', explanation: 'Your cholesterol is high.' }
          ]
        }),
      })
    ) as any;
    
    const { container } = render(<App />);
    expect(await screen.findByText(/Family Health Dashboard/i)).toBeInTheDocument();
    
    // Switch to Analysis tab
    fireEvent.click(screen.getByText('Analysis & Prep'));
    expect(await screen.findByText(/Analysis & Prep/i)).toBeInTheDocument();
    
    // Find the file input for lab report
    const fileInput = await waitFor(() => {
      const inputs = container.querySelectorAll('input[type="file"]');
      const input = Array.from(inputs).find(input => input.getAttribute('accept')?.includes('pdf'));
      if (!input) throw new Error('Input not found');
      return input as HTMLInputElement;
    });
    
    // Create a mock file
    const file = new File(['dummy content'], 'report.pdf', { type: 'application/pdf' });
    
    // Trigger file upload
    fireEvent.change(fileInput, { target: { files: [file] } });
    
    // Wait for the result to appear
    expect(await screen.findByText(/Results \(Plain English\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Hemoglobin: 14.5/i)).toBeInTheDocument();
    expect(screen.getByText(/Your hemoglobin is normal./i)).toBeInTheDocument();
    expect(screen.getByText(/Cholesterol: 250/i)).toBeInTheDocument();
    expect(screen.getByText(/Your cholesterol is high./i)).toBeInTheDocument();
    expect(screen.getAllByText(/HIGH/i)[0]).toBeInTheDocument();
  });
});
