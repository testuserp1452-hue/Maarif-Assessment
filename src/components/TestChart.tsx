import React, { useEffect, useRef } from 'react';
import { Chart, LineElement, PointElement, LineController, CategoryScale, LinearScale, Filler, Tooltip, Legend } from 'chart.js';

Chart.register(LineElement, PointElement, LineController, CategoryScale, LinearScale, Filler, Tooltip, Legend);

const TestChart: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!canvasRef.current) return;
    
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    console.log('Test chart: Canvas and ctx found', { canvas, ctx });

    try {
      const chart = new Chart(ctx, {
        type: 'line',
        data: {
          labels: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'],
          datasets: [{
            label: 'Test Data',
            data: [12, 19, 3, 5, 2, 3],
            borderColor: '#1D9E75',
            backgroundColor: 'rgba(29, 158, 117, 0.1)',
            tension: 0.4
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: true }
          },
          scales: {
            y: { beginAtZero: true }
          }
        }
      });
      
      console.log('Test chart created successfully:', chart);
      
      return () => {
        chart.destroy();
      };
    } catch (error) {
      console.error('Error creating test chart:', error);
    }
  }, []);

  return (
    <div style={{ width: '400px', height: '300px', border: '2px solid #1D9E75', padding: '10px' }}>
      <h3>Test Chart</h3>
      <canvas ref={canvasRef} style={{ width: '100%', height: '250px' }} />
    </div>
  );
};

export default TestChart;
