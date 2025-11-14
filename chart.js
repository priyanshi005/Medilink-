import Chart from 'https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js';

const ctx = document.getElementById('healthChart');

const data = {
  labels: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'],
  datasets: [{
    label: 'BMI Trend',
    data: [22.5, 22.7, 23.0, 22.8, 23.2, 22.9],
    borderColor: '#ffffff',
    backgroundColor: 'rgba(255,255,255,0.2)',
    fill: true,
    tension: 0.4,
    pointBackgroundColor: '#fff'
  }]
};

new Chart(ctx, {
  type: 'line',
  data: data,
  options: {
    responsive: true,
    plugins: {
      legend: { labels: { color: '#fff' } }
    },
    scales: {
      x: { ticks: { color: '#fff' }, grid: { color: 'rgba(255,255,255,0.1)' } },
      y: { ticks: { color: '#fff' }, grid: { color: 'rgba(255,255,255,0.1)' } }
    }
  }
});
