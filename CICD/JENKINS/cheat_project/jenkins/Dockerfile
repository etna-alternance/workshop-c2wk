FROM jenkins/jenkins:2.580.3-lts-jdk21

# the docker command, to talk to the Docker of the host
COPY --from=docker:29-cli /usr/local/bin/docker /usr/local/bin/docker

# the only plugins we need: pipelines, git, and docker agents
RUN jenkins-plugin-cli --plugins workflow-aggregator git docker-workflow
