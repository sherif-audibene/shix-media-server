// Builds from the repo and deploys to a local systemd service on the same box.
// Prerequisites on the Jenkins agent / server (see deploy/DEPLOY.md):
//   - Node 20+ and corepack (for pnpm), system ffmpeg, nginx
//   - The deploy dir owned by the Jenkins user
//   - A sudoers rule allowing: systemctl restart shix-media-server
pipeline {
  agent any

  environment {
    DEPLOY_DIR = '/opt/shix-media-server'
    // corepack downloads the pinned pnpm into its cache; the default XDG cache
    // (/config/xdg/cache) isn't writable by the agent user. Point it at the
    // always-writable workspace to avoid EACCES on `pnpm install`.
    COREPACK_HOME = "${WORKSPACE}/.corepack"
  }

  options {
    timestamps()
    disableConcurrentBuilds()
    timeout(time: 20, unit: 'MINUTES')
  }

  stages {
    stage('Checkout') {
      steps { checkout scm }
    }

    stage('Install') {
      // pnpm is provided system-wide via corepack (set up in deploy/provision.sh).
      steps {
        sh 'pnpm install --frozen-lockfile'
      }
    }

    stage('Verify') {
      steps {
        sh 'pnpm lint'
        sh 'pnpm typecheck'
      }
    }

    stage('Build') {
      steps { sh 'pnpm build' }
    }

    stage('Deploy') {
      steps {
        sh '''
          mkdir -p "$DEPLOY_DIR"
          # Sync build + deps into the live dir. Never touch the server's
          # secrets (.env.local), favourites (.data) or its git metadata.
          rsync -a --delete \
            --exclude='.git' \
            --exclude='.env.local' \
            --exclude='.data' \
            ./ "$DEPLOY_DIR/"

          # Restart via whichever init system is present.
          if [ -d /run/systemd/system ]; then
            sudo /usr/bin/systemctl restart shix-media-server
          else
            sudo /usr/sbin/service shix-media-server restart
          fi

          # Install the Monit check (skipped if monit isn't installed).
          if command -v monit >/dev/null; then
            sudo cp deploy/monit.conf /etc/monit/conf.d/shix-media-server.conf
            sudo monit -t && sudo monit reload
          fi
        '''
      }
    }

    stage('Smoke test') {
      steps {
        sh '''
          for i in $(seq 1 30); do
            if curl -fsS -o /dev/null http://127.0.0.1:6302/login; then
              echo "service is up"; exit 0
            fi
            sleep 1
          done
          echo "service did not come up"; exit 1
        '''
      }
    }
  }

  post {
    success { echo "Deployed build #${env.BUILD_NUMBER}" }
    failure { echo 'Deploy failed — previous version still running.' }
  }
}
